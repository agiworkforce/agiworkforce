import { randomBytes } from 'node:crypto';
import { createServer, type AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';

import { SOURCE_SCAN_DEFAULTS } from '../src/config.ts';
import type { SignatureStatus } from '../src/clamd.ts';
import { checkSourceUrl } from '../src/source-fetch.ts';
import {
  createPdfActiveContentDetector,
  createSourceScanLiveness,
  runSourceScan,
  scanDeadlineMs,
  signatureReason,
  type LiveScanEnd,
} from '../src/source-scan.ts';
import { startFakeClamd } from './fake-clamd.ts';
import { startFakeSource } from './fake-source.ts';

const HOSTS = ['storage.test-bucket.example'];
const MIB = 1024 * 1024;
const GOOD: SignatureStatus = {
  engine: '1.4.6',
  version: 27790,
  publishedAt: new Date('2026-09-28T04:00:00Z'),
};

function detects(...chunks: string[]): boolean {
  const detector = createPdfActiveContentDetector();
  for (const chunk of chunks) detector.push(Buffer.from(chunk, 'latin1'));
  return detector.finish();
}

function detectsInChunks(bytes: Buffer, chunkSize: number): boolean {
  const detector = createPdfActiveContentDetector();
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    detector.push(bytes.subarray(offset, offset + chunkSize));
  }
  return detector.finish();
}

function pdfWithStream(body: Buffer, before = '', after = ''): Buffer {
  return Buffer.concat([
    Buffer.from(
      `%PDF-1.7\n${before}1 0 obj\n<< /Length ${body.length} /Filter /FlateDecode >>\nstream\r\n`,
      'latin1',
    ),
    body,
    Buffer.from(`\r\nendstream\nendobj\n${after}%%EOF\n`, 'latin1'),
  ]);
}

function tokenLadenBody(size: number): Buffer {
  const body = randomBytes(size);
  const chunk = 64 * 1024;
  const planted: Array<[number, string]> = [
    [1000, '/JS '],
    [chunk - 4, '/JavaScript('],
    [3 * chunk - 1, '/EmbeddedFile/'],
    [size - 200, '/Launch<<'],
  ];
  for (const [offset, token] of planted) body.write(token, offset, 'latin1');
  return body;
}

describe('per-scan deadline', () => {
  it('is the base plus the time the slowest allowed rate needs for the declared bytes', () => {
    expect(scanDeadlineMs(500 * MIB, SOURCE_SCAN_DEFAULTS)).toBe(130_000);
    expect(scanDeadlineMs(10 * MIB, SOURCE_SCAN_DEFAULTS)).toBe(32_000);
    expect(scanDeadlineMs(1, { baseMs: 1000, minBytesPerSec: 3 })).toBe(1334);
  });
});

describe('source URL rules', () => {
  it('accepts an https URL on an allowlisted host', () => {
    const checked = checkSourceUrl(
      'https://STORAGE.test-bucket.example/chat/abc?X-Amz-Signature=1',
      HOSTS,
    );
    expect(checked).toMatchObject({ ok: true });
  });

  it.each([
    ['http://storage.test-bucket.example/a', 'not_https'],
    ['https://other.example/a', 'host_not_allowed'],
    ['https://storage.test-bucket.example.evil.example/a', 'host_not_allowed'],
    ['https://127.0.0.1/a', 'ip_literal'],
    ['https://0x7f000001/a', 'ip_literal'],
    ['https://[::1]/a', 'ip_literal'],
    ['https://user:pass@storage.test-bucket.example/a', 'credentials'],
    ['https://storage.test-bucket.example:8443/a', 'port'],
    ['not a url', 'invalid_url'],
  ])('refuses %s as %s', (url, rule) => {
    expect(checkSourceUrl(url, HOSTS)).toEqual({ ok: false, rule });
  });
});

describe('PDF active content tokens', () => {
  it.each(['/JavaScript ', '/JS(', '/Launch<<', '/EmbeddedFile/'])('finds %s', (token) => {
    expect(detects(`%PDF-1.7 ${token} rest`)).toBe(true);
  });

  it('finds a token split across chunks and one at the very end of the stream', () => {
    expect(detects('%PDF-1.7 /Java', 'Scr', 'ipt >>')).toBe(true);
    expect(detects('%PDF-1.7 /Embedded', 'File')).toBe(true);
    expect(detects('%PDF-1.7 ', '/', 'J', 'S')).toBe(true);
  });

  it('ignores names that only start with a token', () => {
    expect(detects('%PDF-1.7 /JSX /Launcher /JavaScriptX /EmbeddedFiles')).toBe(false);
    expect(detects('%PDF-1.7 /JS', 'X')).toBe(false);
  });

  it('reads past a 32 MiB stream body whose random bytes hold every token', () => {
    const pdf = pdfWithStream(tokenLadenBody(32 * MIB));

    expect(detectsInChunks(pdf, 64 * 1024)).toBe(false);
  });

  it('still finds a token before or after a large stream body', () => {
    const body = tokenLadenBody(4 * MIB);

    expect(detectsInChunks(pdfWithStream(body, '<< /S /Launch /F (a.exe) >>\n'), 64 * 1024)).toBe(
      true,
    );
    expect(
      detectsInChunks(pdfWithStream(body, '', '2 0 obj << /JS (app.alert(1)) >>\n'), 64 * 1024),
    ).toBe(true);
  });

  it('follows stream and endstream keywords split at any chunk boundary', () => {
    const inside = Buffer.from('/JS (inside) /Launch ', 'latin1');
    const clean = pdfWithStream(inside);
    const active = pdfWithStream(inside, '', '/EmbeddedFile ');

    for (let size = 1; size <= 12; size += 1) {
      expect({ size, found: detectsInChunks(clean, size) }).toEqual({ size, found: false });
      expect({ size, found: detectsInChunks(active, size) }).toEqual({ size, found: true });
    }
  });

  it('treats the stream keyword as a stream only after a dictionary', () => {
    expect(detects('%PDF-1.7 (a stream\n) /JS (x) endstream')).toBe(true);
    expect(detects('%PDF-1.7 << /Length 3 >>\nstream\nabc\nendstream /JavaScript ')).toBe(true);
  });
});

describe('PDF stream openers', () => {
  const FORGED_TAIL = '1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n';

  it('does not start a skipped region at a stream keyword inside a comment', () => {
    expect(detects(`%PDF-1.7\n% >>\nstream\n${FORGED_TAIL}%%EOF\n`)).toBe(true);
    expect(detects(`%PDF-1.7\n1 0 obj << /A 1 >> % >> stream\n${FORGED_TAIL}%%EOF\n`)).toBe(true);
  });

  it('does not start a skipped region at a stream keyword inside a string', () => {
    expect(detects(`%PDF-1.7\n<< /Title (>>stream\n) >>\n${FORGED_TAIL}%%EOF\n`)).toBe(true);
    expect(detects(`%PDF-1.7\n<< /Title (a \\) >> stream\n b) >>\n${FORGED_TAIL}%%EOF\n`)).toBe(
      true,
    );
    expect(detects(`%PDF-1.7\n<< /Title (a (b) >>\nstream\n c) >>\n${FORGED_TAIL}%%EOF\n`)).toBe(
      true,
    );
  });

  it('does not start a skipped region at a stream keyword inside a hex string', () => {
    expect(detects(`%PDF-1.7\n<< /ID <41 >>\nstream\n 42> >>\n${FORGED_TAIL}%%EOF\n`)).toBe(true);
  });

  it('still opens a stream after a string, a comment and a hex string that hold other marks', () => {
    const opened = (before: string) =>
      detects(
        `%PDF-1.7\n${before}/Filter /FlateDecode >>\nstream\n/JS /Launch /EmbeddedFile \nendstream\n%%EOF\n`,
      );

    expect(opened('<< /T (100%) ')).toBe(false);
    expect(opened('<< /T (a \\( b) ')).toBe(false);
    expect(opened('<< /T (a (b) c) ')).toBe(false);
    expect(opened('<< /I <4141> ')).toBe(false);
    expect(opened('<< /L 1 >> % >> stream\n<< /L 2 ')).toBe(false);
  });

  it('reads forged and genuine openers the same at every chunk size', () => {
    const files = [
      `%PDF-1.7\n% >>\nstream\n${FORGED_TAIL}%%EOF\n`,
      `%PDF-1.7\n<< /T (a \\) >>\nstream\n b) >>\n${FORGED_TAIL}`,
      `%PDF-1.7\n<< /I <41\n42> /T (100%) /Filter /F >>\r\nstream\r\n/JS /Launch \r\nendstream\n%%EOF\n`,
    ];
    const expected = [true, true, false];

    for (const [index, file] of files.entries()) {
      for (let size = 1; size <= 14; size += 1) {
        expect({ index, size, found: detectsInChunks(Buffer.from(file, 'latin1'), size) }).toEqual({
          index,
          size,
          found: expected[index],
        });
      }
    }
  });

  it('refuses a file that ends inside a stream', () => {
    expect(detects('%PDF-1.7\n<< /Length 9 >>\nstream\nplain data')).toBe(true);
    expect(detects('%PDF-1.7\n<< /Length 9 >>\nstream\nplain data\nendstream\n')).toBe(false);
  });
});

describe('PDF stream bodies', () => {
  const unfiltered = (body: string) =>
    `%PDF-1.7\n1 0 obj\n<< /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\n%%EOF\n`;
  const everyChunkSize = (file: string) =>
    Array.from({ length: 16 }, (_, index) =>
      detectsInChunks(Buffer.from(file, 'latin1'), index + 1),
    );

  it('finds an active object placed in the body of an unfiltered stream', () => {
    const file = unfiltered('<< /S /JavaScript /JS (app.alert(1)) >>');

    expect(detects(file)).toBe(true);
    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => true));
    expect(detects(unfiltered('/Launch'))).toBe(true);
    expect(detects(unfiltered('/EmbeddedFile'))).toBe(true);
    expect(detects(unfiltered('<</S/Launch/F(a.exe)>>'))).toBe(true);
    expect(detects(unfiltered('<</Type/EmbeddedFile>>'))).toBe(true);
    expect(detects('%PDF-1.7\n<< /Length 7 >>\nstream\n', '/Launch\nendstream\n')).toBe(true);
    const split = unfiltered('x << /JS (a) >>');
    const edge = split.indexOf('<<') + 1;
    expect(detects(split.slice(0, edge), split.slice(edge))).toBe(true);
  });

  it('finds a token whose letters are written as # escapes, at every chunk size', () => {
    for (const name of ['/JavaScr#69pt', '/J#53', '/#4aS', '/#4c#61#75#6E#63#68']) {
      const files = [
        `%PDF-1.7\n1 0 obj\n<< /S ${name} >>\nendobj\n`,
        `%PDF-1.7\n<< /A (x ${name} y) >>\n`,
        unfiltered(`<< /S ${name} >>`),
        unfiltered(name),
      ];
      for (const file of files) {
        expect({ file, found: everyChunkSize(file) }).toEqual({
          file,
          found: Array.from({ length: 16 }, () => true),
        });
      }
    }
    expect(detects('%PDF-1.7 /J#53')).toBe(true);
    expect(everyChunkSize('%PDF-1.7 << /J#54 /JavaScr#6apt >> ')).toEqual(
      Array.from({ length: 16 }, () => false),
    );
  });

  it('reads prose in an unfiltered body as prose until a dictionary opens', () => {
    const prose = [
      'See https://example.com/JS/app.js and https://example.com/Launch< for details.',
      'Each object closes with endobj; scripts live under /JS/ and /Launch/ folders.',
    ].join('\n');

    expect(everyChunkSize(unfiltered(prose))).toEqual(Array.from({ length: 16 }, () => false));
    expect(everyChunkSize(unfiltered(`${prose}\n<< /S /JavaScript >>`))).toEqual(
      Array.from({ length: 16 }, () => true),
    );
  });

  // SCANNER-PDF-TOKEN-SCAN-RESIDUALS-01: a URL carve-out after the first `<<`
  // would have to tell a string literal from the names around it. These are
  // the files it must still refuse: a key after a URL string, a string that a
  // naive escape reading would think still open, and tokens that follow
  // another name.
  it('still counts a token after a URL string once a dictionary has opened', () => {
    for (const body of [
      '<< /MCID 0 >> BDC (see https://example.com/JS/app.js) Tj << /S /JavaScript /JS (app.alert(1)) >>',
      '<< /MCID 0 >> BDC (https://example.com/\\\\)<</S/JavaScript/JS(app.alert(1))>>',
      '<< /MCID 0 >> BDC (https://example.com/a) Tj <</S/Launch/F(cmd.exe)>>',
      '<< /MCID 0 >> BDC (https://example.com/a) Tj <</Type/EmbeddedFile/Length 1>>',
    ]) {
      expect({ body, found: everyChunkSize(unfiltered(body)) }).toEqual({
        body,
        found: Array.from({ length: 16 }, () => true),
      });
    }
  });

  // Known false refusal, SCANNER-PDF-TOKEN-SCAN-RESIDUALS-01: past the first
  // `<<` a token inside a string literal still counts, so a marked-content body
  // naming a URL is refused. It fails closed; flip this once the body lexes
  // string literals and the test above still passes.
  it('still refuses a URL token in a string literal after the first dictionary', () => {
    const file = unfiltered('<< /MCID 0 >> BDC (see https://example.com/JS/app.js) Tj EMC');

    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => true));
  });

  it('leaves an unfiltered body that holds no token alone, whatever its chunking', () => {
    const file = unfiltered('BT /F1 12 Tf (/JSX /Launcher /EmbeddedFiles) Tj ET');

    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => false));
  });

  it('does not read the body of a stream whose dictionary names a filter', () => {
    const file = `%PDF-1.7\n1 0 obj\n<< /Length 9 /Filter /FlateDecode >>\nstream\n/JS /Launch \nendstream\nendobj\n`;

    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => false));
  });

  it('does not take a filter named in a string, a comment or an earlier object for its own', () => {
    const body = '/JS (x)';
    expect(detects(`%PDF-1.7\n<< /T (/Filter) /Length 7 >>\nstream\n${body}\nendstream\n`)).toBe(
      true,
    );
    expect(
      detects(`%PDF-1.7\n<< /T 1 >> % /Filter\n<< /Length 7 >>\nstream\n${body}\nendstream\n`),
    ).toBe(true);
    expect(
      detects(
        `%PDF-1.7\n1 0 obj << /Filter /F >> endobj\n2 0 obj << /Length 7 >>\nstream\n${body}\nendstream\nendobj\n`,
      ),
    ).toBe(true);
    expect(
      detects(
        `%PDF-1.7\n1 0 obj << /Filter /F /Length 1 >>\nstream\nx\nendstream\nendobj\n2 0 obj << /Length 7 >>\nstream\n${body}\nendstream\nendobj\n`,
      ),
    ).toBe(true);
  });

  it('credits a filter only as a key of the stream dictionary whose value names one', () => {
    const body = '<</S/JavaScript/JS(app.alert(1))>>';
    const stream = (dictionary: string) =>
      `%PDF-1.7\n1 0 obj\n<< ${dictionary} >>\nstream\n${body}\nendstream\nendobj\n%%EOF\n`;
    const read = [
      '/Filter [] /Length 34',
      '/Filter null /Length 34',
      '/Filter 5 0 R /Length 34',
      '/DecodeParms << /Filter /FlateDecode >> /Length 34',
      '/Type /Filter /Length 34',
      '/Length 34 /Type /Filter',
      '/Metadata [ /Filter /FlateDecode ] /Length 34',
      '/Filter << /FlateDecode 1 >> /Length 34',
    ];
    const skipped = [
      '/Filter /FlateDecode /Length 34',
      '/Length 34 /Filter/FlateDecode',
      '/Length 5 0 R /Filter /FlateDecode',
      '/Filter [ /ASCII85Decode /FlateDecode ] /Length 34',
      '/DecodeParms << /Predictor 12 >> /Filter /FlateDecode',
      '/Title (x /Filter y) /Filter /FlateDecode',
    ];

    for (const dictionary of read) {
      for (const size of [1, 3, 7, 4096]) {
        expect({
          dictionary,
          size,
          found: detectsInChunks(Buffer.from(stream(dictionary), 'latin1'), size),
        }).toEqual({ dictionary, size, found: true });
      }
    }
    for (const dictionary of skipped) {
      for (const size of [1, 3, 7, 4096]) {
        expect({
          dictionary,
          size,
          found: detectsInChunks(Buffer.from(stream(dictionary), 'latin1'), size),
        }).toEqual({ dictionary, size, found: false });
      }
    }
  });

  it('finds a bare token at the start of an unfiltered body at every chunk size', () => {
    for (const body of ['/Launch', '/JS (x)', '/EmbeddedFile']) {
      expect({ body, found: everyChunkSize(unfiltered(body)) }).toEqual({
        body,
        found: Array.from({ length: 16 }, () => true),
      });
    }
  });

  it('withdraws a filter a later /Filter key of the same dictionary replaces', () => {
    const body = '<</S/JavaScript/JS(app.alert(1))>>';
    const file = `%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /Filter null >>\nstream\n${body}\nendstream\nendobj\n`;

    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => true));
  });

  it('does not take a name or token that ends in obj for an object keyword', () => {
    const body = '<</JS(x)>>';
    const file = `%PDF-1.7\n<< /Filter /FlateDecode /Xobj 1 >>\nstream\n${body}\nendstream\n`;

    expect(detects(file)).toBe(false);
  });

  it('keeps constant memory and linear time over deeply nested dictionaries', () => {
    const nested = Buffer.from(`%PDF-1.7\n${'<<'.repeat(2 * MIB)}`, 'latin1');
    const started = performance.now();

    expect(detectsInChunks(nested, 64 * 1024)).toBe(false);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('reads a long run with no delimiter in linear time, outside and inside a stream', () => {
    const run = Buffer.alloc(4 * MIB, 'a');
    const outside = Buffer.concat([Buffer.from('%PDF-1.7\n', 'latin1'), run]);
    const inside = Buffer.concat([
      Buffer.from('%PDF-1.7\n<< /Length 1 >>\nstream\n', 'latin1'),
      run,
      Buffer.from('\nendstream\n', 'latin1'),
    ]);

    for (const file of [outside, inside]) {
      for (const chunk of [64 * 1024, MIB]) {
        const started = performance.now();
        expect(detectsInChunks(file, chunk)).toBe(false);
        expect(performance.now() - started).toBeLessThan(2_000);
      }
    }
  });

  it('reads the body of a dictionary holding a malformed long token however it is chunked', () => {
    const file = `%PDF-1.7\n1 0 obj\n<< /Length ${'1'.repeat(600)} /Filter /FlateDecode >>\nstream\n<</JS(x)>>\nendstream\nendobj\n`;
    const edge = file.indexOf('1'.repeat(600)) + 300;

    expect(detects(file.slice(0, edge), file.slice(edge))).toBe(true);
    expect(detects(file)).toBe(true);
    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => true));
  });

  it('credits the filter of a dictionary whose long name crosses a chunk edge at every chunk size', () => {
    const name = `/${'N'.repeat(120)}`;
    const file = `%PDF-1.7\n1 0 obj\n<< ${name} 1 /Length ${'2'.repeat(60)} /Filter /FlateDecode >>\nstream\n<</JS(x)>>\nendstream\nendobj\n`;
    const sizes = [1, 7, 13, 41, 42, 64, 100, 4096];

    expect(sizes.map((size) => detectsInChunks(Buffer.from(file, 'latin1'), size))).toEqual(
      sizes.map(() => false),
    );
  });

  it('reads the body when any /Filter key of the dictionary names no filter', () => {
    const body = '<</S/JavaScript/JS(app.alert(1))>>';
    for (const dictionary of [
      '/Filter null /Filter /FlateDecode',
      '/Filter [] /Filter /FlateDecode',
      '/Filter 5 0 R /Filter [ /FlateDecode ]',
    ]) {
      const file = `%PDF-1.7\n1 0 obj\n<< ${dictionary} >>\nstream\n${body}\nendstream\nendobj\n`;
      expect({ dictionary, found: everyChunkSize(file) }).toEqual({
        dictionary,
        found: Array.from({ length: 16 }, () => true),
      });
    }
  });

  it('does not open a stream after a nested dictionary closes', () => {
    for (const action of [
      '/S/JavaScript/JS(app.alert(1))',
      '/S/Launch/F(cmd.exe)',
      '/Type/EmbeddedFile/Length 1',
    ]) {
      const file = `%PDF-1.7\n1 0 obj\n<< /X << >>\nstream\n${action} >>\nendstream\nendobj\n`;
      expect({ action, found: everyChunkSize(file) }).toEqual({
        action,
        found: Array.from({ length: 16 }, () => true),
      });
    }
  });

  it('refuses a stream that is not closed before its object ends', () => {
    const hidden = '3 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj\n';
    const file = `%PDF-1.7\n1 0 obj << /Length 4 /Filter /F >>\nstream\nabcd\nendobj\n${hidden}2 0 obj << /Length 1 /Filter /F >>\nstream\nx\nendstream\nendobj\n%%EOF\n`;
    const benign = file.replace(hidden, '');

    expect(everyChunkSize(file)).toEqual(Array.from({ length: 16 }, () => true));
    expect(everyChunkSize(benign)).toEqual(Array.from({ length: 16 }, () => true));
  });

  it('still accepts a well-formed file whose streams all close', () => {
    expect(
      detects(
        `%PDF-1.7\n1 0 obj << /Length 4 /Filter /F >>\nstream\nabcd\nendstream\nendobj\n2 0 obj << /Length 3 >>\nstream\nxyz\nendstream\nendobj\n%%EOF\n`,
      ),
    ).toBe(false);
  });
});

describe('signature reasons', () => {
  it('names encrypted and limit detections and leaves malware unnamed', () => {
    expect(signatureReason('Heuristics.Encrypted.PDF')).toBe('encrypted');
    expect(signatureReason('Heuristics.Limits.Exceeded.MaxFileSize')).toBe('limits_exceeded');
    expect(signatureReason('Win.Test.EICAR_HDB-1')).toBeUndefined();
  });
});

describe('source scan liveness', () => {
  it('passes probe results through while no source scan is live', () => {
    const liveness = createSourceScanLiveness();
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: false,
      signatures: null,
    });
  });

  it('counts the EICAR half alive and uses the last good signatures during a live scan', () => {
    const liveness = createSourceScanLiveness();
    liveness.observe({ scanning: true, signatures: GOOD });
    const scan = liveness.begin();

    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: true,
      signatures: GOOD,
    });

    scan.end('answered');
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: false,
      signatures: null,
    });
  });

  it('has no signatures to offer when none was ever read', () => {
    const liveness = createSourceScanLiveness();
    liveness.begin();
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: true,
      signatures: null,
    });
  });

  it('withholds the exemption after a deadline with no reply until a probe succeeds', () => {
    const liveness = createSourceScanLiveness();
    liveness.observe({ scanning: true, signatures: GOOD });
    liveness.begin().end('deadline');

    const later = liveness.begin();
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: false,
      signatures: null,
    });

    liveness.observe({ scanning: true, signatures: GOOD });
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: true,
      signatures: GOOD,
    });
    later.end('answered');
  });

  it('exempts a probe asked during a live scan even when its answer arrives after the scan ended', () => {
    const liveness = createSourceScanLiveness();
    liveness.observe({ scanning: true, signatures: GOOD });
    const scan = liveness.begin();
    const asked = liveness.ask();
    scan.end('answered');

    expect(liveness.observe({ scanning: false, signatures: null }, asked)).toEqual({
      scanning: true,
      signatures: GOOD,
    });
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: false,
      signatures: null,
    });
  });

  it('marks earlier probes stale when the last live scan ends and at every deadline', () => {
    const liveness = createSourceScanLiveness();
    const stale = vi.fn();
    liveness.onStale(stale);

    const first = liveness.begin();
    const second = liveness.begin();
    first.end('answered');
    expect(stale).not.toHaveBeenCalled();
    second.end('answered');
    expect(stale).toHaveBeenCalledTimes(1);

    const third = liveness.begin();
    const fourth = liveness.begin();
    third.end('deadline');
    expect(stale).toHaveBeenCalledTimes(2);
    fourth.end('closed');
    expect(stale).toHaveBeenCalledTimes(3);
  });

  it('does not let a probe asked before a deadline lift the withholding', () => {
    const liveness = createSourceScanLiveness();
    liveness.observe({ scanning: true, signatures: GOOD });
    const asked = liveness.ask();
    liveness.begin().end('deadline');
    liveness.observe({ scanning: true, signatures: GOOD }, asked);

    liveness.begin();
    expect(liveness.observe({ scanning: false, signatures: null })).toEqual({
      scanning: false,
      signatures: null,
    });
  });

  it('counts each scan once however often it ends', () => {
    const liveness = createSourceScanLiveness();
    const first = liveness.begin();
    const second = liveness.begin();
    first.end('closed');
    first.end('closed');
    expect(liveness.observe({ scanning: false, signatures: null }).scanning).toBe(true);
    second.end('answered');
    expect(liveness.observe({ scanning: false, signatures: null }).scanning).toBe(false);
  });
});

describe('runSourceScan', () => {
  it("ends the live scan at clamd's early reply or close, not when the source has been read to the end", async () => {
    const clamd = await startFakeClamd({ refuseStream: 'stream: OK' });
    const source = await startFakeSource();
    const path = '/chat-attachments/staging/early-reply';
    const bytes = randomBytes(1024 * 1024);
    const etag = source.put(path, { bytes, mode: 'slow', slowChunkMs: 4000 });
    const real = createSourceScanLiveness();
    const ends: Array<{ how: LiveScanEnd; at: number }> = [];
    const signals: AbortSignal[] = [];
    const started = Date.now();

    try {
      const verdict = await runSourceScan(
        {
          jobId: 'early-reply:1',
          sourceUrl: new URL(source.urlFor(path)),
          byteCount: bytes.length,
          etag,
          mimeType: 'application/octet-stream',
          deadlineMs: 60_000,
        },
        {
          clamd: clamd.address,
          fetchSource: (url, init) => {
            if (init.signal) signals.push(init.signal);
            return source.fetchSource(url, init);
          },
          liveness: {
            ...real,
            begin: () => {
              const live = real.begin();
              return {
                end: (how) => {
                  ends.push({ how, at: Date.now() - started });
                  live.end(how);
                },
              };
            },
          },
          log: () => undefined,
          now: Date.now,
        },
      );

      expect(verdict).toMatchObject({ outcome: 'incomplete', reason: 'scan_failed' });
      expect(verdict.bytes).toBeLessThan(bytes.length);
      expect(ends).toHaveLength(1);
      expect(['answered', 'closed']).toContain(ends[0]?.how);
      expect(ends[0]?.at).toBeLessThan(2000);
      expect(Date.now() - started).toBeLessThan(2000);
      expect(signals.map((signal) => signal.aborted)).toEqual([true]);
      expect(real.observe({ scanning: false, signatures: null }).scanning).toBe(false);
    } finally {
      await source.close();
      await clamd.close();
    }
  }, 30_000);

  it('releases the opened download when clamd cannot be reached', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const { port } = closed.address() as AddressInfo;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const source = await startFakeSource();
    const path = '/chat-attachments/staging/unreachable-clamd';
    const bytes = randomBytes(1024 * 1024);
    const etag = source.put(path, { bytes, mode: 'slow', slowChunkMs: 2000 });
    const opened: Response[] = [];
    const signals: AbortSignal[] = [];

    try {
      const verdict = await runSourceScan(
        {
          jobId: 'unreachable-clamd:1',
          sourceUrl: new URL(source.urlFor(path)),
          byteCount: bytes.length,
          etag,
          mimeType: 'application/octet-stream',
          deadlineMs: 30_000,
        },
        {
          clamd: { host: '127.0.0.1', port },
          fetchSource: async (url, init) => {
            if (init.signal) signals.push(init.signal);
            const response = await source.fetchSource(url, init);
            opened.push(response);
            return response;
          },
          liveness: createSourceScanLiveness(),
          log: () => undefined,
          now: Date.now,
        },
      );

      expect(verdict).toMatchObject({ outcome: 'incomplete', reason: 'scan_failed', bytes: 0 });
      expect(signals.map((signal) => signal.aborted)).toEqual([true]);
      const reader = opened[0]?.body?.getReader();
      await expect(reader?.read()).rejects.toThrow();
    } finally {
      await source.close();
    }
  });

  it('does not begin a live scan for a source chunk that arrives after the scan is over', async () => {
    const hangUp = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => hangUp.listen(0, '127.0.0.1', resolve));
    const { port } = hangUp.address() as AddressInfo;
    const liveness = createSourceScanLiveness();
    const bytes = randomBytes(1024);
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        setTimeout(() => {
          controller.enqueue(bytes);
          controller.close();
        }, 300);
      },
    });

    try {
      const verdict = await runSourceScan(
        {
          jobId: 'late-chunk:1',
          sourceUrl: new URL('https://storage.test-bucket.example/chat-attachments/staging/late'),
          byteCount: bytes.length,
          etag: '"late"',
          mimeType: 'application/octet-stream',
          deadlineMs: 30_000,
        },
        {
          clamd: { host: '127.0.0.1', port },
          fetchSource: async () => new Response(body, { headers: { etag: '"late"' } }),
          liveness,
          log: () => undefined,
          now: Date.now,
        },
      );

      expect(verdict).toMatchObject({ outcome: 'incomplete', reason: 'scan_failed', bytes: 0 });
      await new Promise((resolve) => setTimeout(resolve, 700));
      expect(liveness.ask().live).toBe(false);
      expect(liveness.observe({ scanning: false, signatures: null }).scanning).toBe(false);
    } finally {
      await new Promise<void>((resolve) => hangUp.close(() => resolve()));
    }
  });
});
