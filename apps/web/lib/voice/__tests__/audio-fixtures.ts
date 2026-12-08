/**
 * Builds small, readable audio containers for duration tests. The payloads
 * are silent placeholders; only the structure a duration reader inspects is
 * real. One Opus packet here is a 20 ms SILK frame (TOC 0x08).
 */

const OPUS_20MS_TOC = 0x08;
export const OPUS_PRE_SKIP = 312;

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function text(value: string): Uint8Array {
  return Uint8Array.from(value, (char) => char.charCodeAt(0));
}

function u16le(value: number): Uint8Array {
  return Uint8Array.of(value & 0xff, (value >> 8) & 0xff);
}

function u32le(value: number): Uint8Array {
  return Uint8Array.of(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, value >>> 24);
}

function u32be(value: number): Uint8Array {
  return Uint8Array.of(value >>> 24, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
}

export function opusPacket(bytes: number): Uint8Array {
  const packet = new Uint8Array(bytes);
  packet[0] = OPUS_20MS_TOC;
  return packet;
}

const UNKNOWN_SIZE = Uint8Array.of(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff);

function ebmlSize(size: number): Uint8Array {
  if (size < 0x7f) return Uint8Array.of(0x80 | size);
  if (size < 0x3fff) return Uint8Array.of(0x40 | (size >> 8), size & 0xff);
  return Uint8Array.of(0x10 | (size >>> 24), (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff);
}

function ebml(id: readonly number[], payload: Uint8Array, unknownSize = false): Uint8Array {
  return concat([
    Uint8Array.from(id),
    unknownSize ? UNKNOWN_SIZE : ebmlSize(payload.length),
    payload,
  ]);
}

export interface WebmOptions {
  packets: number;
  packetBytes: number;
  declaredDurationMs?: number;
  laced?: boolean;
}

/** A WebM file shaped like a MediaRecorder recording: unknown-size Segment and Clusters. */
export function webmOpus(options: WebmOptions): Uint8Array {
  const header = ebml([0x1a, 0x45, 0xdf, 0xa3], ebml([0x42, 0x82], text('webm')));
  const info = ebml(
    [0x15, 0x49, 0xa9, 0x66],
    concat([
      ebml([0x2a, 0xd7, 0xb1], Uint8Array.of(0x0f, 0x42, 0x40)),
      ...(options.declaredDurationMs === undefined
        ? []
        : [
            ebml(
              [0x44, 0x89],
              new Uint8Array(new Float64Array([options.declaredDurationMs]).buffer).reverse(),
            ),
          ]),
    ]),
  );
  const tracks = ebml(
    [0x16, 0x54, 0xae, 0x6b],
    ebml(
      [0xae],
      concat([
        ebml([0xd7], Uint8Array.of(1)),
        ebml([0x86], text('A_OPUS')),
        ebml([0x83], Uint8Array.of(2)),
      ]),
    ),
  );
  const clusters: Uint8Array[] = [];
  const perCluster = 50;
  for (let first = 0; first < options.packets; first += perCluster) {
    const blocks: Uint8Array[] = [ebml([0xe7], u16be(first * 20))];
    for (let index = first; index < Math.min(options.packets, first + perCluster); index += 1) {
      const relative = (index - first) * 20;
      blocks.push(
        ebml(
          [0xa3],
          concat([
            Uint8Array.of(0x81, relative >> 8, relative & 0xff, options.laced ? 0x82 : 0x80),
            opusPacket(options.packetBytes),
          ]),
        ),
      );
    }
    clusters.push(ebml([0x1f, 0x43, 0xb6, 0x75], concat(blocks), true));
  }
  return concat([
    header,
    ebml([0x18, 0x53, 0x80, 0x67], concat([info, tracks, ...clusters]), true),
  ]);
}

function u16be(value: number): Uint8Array {
  return Uint8Array.of((value >> 8) & 0xff, value & 0xff);
}

function oggPage(
  flags: number,
  granule: number,
  sequence: number,
  packets: readonly Uint8Array[],
): Uint8Array {
  const lacing = packets.map((packet) => packet.length);
  return concat([
    text('OggS'),
    Uint8Array.of(0, flags),
    u32le(granule),
    u32le(0),
    u32le(7),
    u32le(sequence),
    u32le(0),
    Uint8Array.of(lacing.length, ...lacing),
    ...packets,
  ]);
}

export interface OggOptions {
  packets: number;
  packetBytes: number;
  granuleOverride?: number;
}

export function oggOpus(options: OggOptions): Uint8Array {
  const head = concat([
    text('OpusHead'),
    Uint8Array.of(1, 1),
    u16le(OPUS_PRE_SKIP),
    u32le(48_000),
    Uint8Array.of(0, 0, 0),
  ]);
  const tags = concat([text('OpusTags'), u32le(0), u32le(0)]);
  const pages = [oggPage(0x02, 0, 0, [head]), oggPage(0, 0, 1, [tags])];
  let samples = 0;
  for (let first = 0; first < options.packets; first += 50) {
    const count = Math.min(50, options.packets - first);
    samples += count * 960;
    const last = first + count >= options.packets;
    pages.push(
      oggPage(
        last ? 0x04 : 0,
        last && options.granuleOverride !== undefined ? options.granuleOverride : samples,
        pages.length,
        Array.from({ length: count }, () => opusPacket(options.packetBytes)),
      ),
    );
  }
  return concat(pages);
}

export function wav(options: {
  format: number;
  sampleRate: number;
  channels: number;
  bits: number;
  dataBytes: number;
}): Uint8Array {
  const byteRate = options.sampleRate * options.channels * (options.bits / 8);
  const fmt = concat([
    u16le(options.format),
    u16le(options.channels),
    u32le(options.sampleRate),
    u32le(byteRate),
    u16le(options.channels * (options.bits / 8)),
    u16le(options.bits),
  ]);
  return concat([
    text('RIFF'),
    u32le(36 + options.dataBytes),
    text('WAVE'),
    text('fmt '),
    u32le(fmt.length),
    fmt,
    text('data'),
    u32le(options.dataBytes),
    new Uint8Array(options.dataBytes),
  ]);
}

function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(payload);
  return concat([u32be(8 + body.length), text(type), body]);
}

function fullHeaderV0(timescale: number, duration: number): Uint8Array {
  return concat([new Uint8Array(4), new Uint8Array(8), u32be(timescale), u32be(duration)]);
}

const AAC_RATE_INDEX: Record<number, number> = { 48_000: 3, 44_100: 4, 16_000: 8 };

/** An M4A file holding `frames` AAC-LC frames at `sampleRate`. */
export function m4aAac(options: {
  frames: number;
  sampleRate: number;
  frameBytes: number;
  headerSeconds?: number;
}): Uint8Array {
  const headerSeconds = options.headerSeconds ?? (options.frames * 1_024) / options.sampleRate;
  const rateIndex = AAC_RATE_INDEX[options.sampleRate]!;
  const audioSpecificConfig = Uint8Array.of(
    (2 << 3) | (rateIndex >> 1),
    ((rateIndex & 1) << 7) | (1 << 3),
  );
  const decoderSpecific = concat([
    Uint8Array.of(0x05, audioSpecificConfig.length),
    audioSpecificConfig,
  ]);
  const decoderConfig = concat([
    Uint8Array.of(0x04, 13 + decoderSpecific.length, 0x40, 0x15),
    new Uint8Array(11),
    decoderSpecific,
  ]);
  const esDescriptor = concat([
    Uint8Array.of(0x03, 3 + decoderConfig.length, 0, 1, 0),
    decoderConfig,
  ]);
  const mp4a = box(
    'mp4a',
    new Uint8Array(6),
    Uint8Array.of(0, 1),
    new Uint8Array(8),
    Uint8Array.of(0, 1, 0, 16, 0, 0, 0, 0),
    u32be(options.sampleRate * 65_536),
    box('esds', new Uint8Array(4), esDescriptor),
  );
  const stbl = box(
    'stbl',
    box('stsd', new Uint8Array(4), u32be(1), mp4a),
    box('stsz', new Uint8Array(4), u32be(options.frameBytes), u32be(options.frames)),
  );
  const trak = box(
    'trak',
    box(
      'mdia',
      box('mdhd', fullHeaderV0(options.sampleRate, Math.round(headerSeconds * options.sampleRate))),
      box('hdlr', new Uint8Array(8), text('soun'), new Uint8Array(13)),
      box('minf', stbl),
    ),
  );
  const moov = box(
    'moov',
    box('mvhd', fullHeaderV0(1_000, Math.round(headerSeconds * 1_000))),
    trak,
  );
  return concat([
    box('ftyp', text('M4A '), u32be(0), text('isomM4A ')),
    moov,
    box('mdat', new Uint8Array(options.frames * options.frameBytes)),
  ]);
}
