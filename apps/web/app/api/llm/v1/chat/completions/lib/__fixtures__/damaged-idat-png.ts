import { deflateSync } from 'node:zlib';

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function pngChunkChecksum(type: string, data: Buffer): number {
  return crc32(Buffer.concat([Buffer.from(type, 'ascii'), data]));
}

function chunk(type: string, data: Buffer, checksum = pngChunkChecksum(type, data)): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(checksum);
  return Buffer.concat([length, Buffer.from(type, 'ascii'), data, crc]);
}

/** Where the IDAT payload starts: signature, the 25-byte IHDR chunk, then IDAT's length and type. */
export const IDAT_DATA_OFFSET = 8 + 25 + 8;

/**
 * A 400x300 RGB PNG with one IDAT whose pixel bytes were altered after it was
 * written, the shape of the file that broke a production chat: signature,
 * IHDR and the chunk layout are intact and a browser draws it, but the IDAT
 * checksum is wrong and the zlib stream fails its Adler-32 data check. The
 * stream is stored rather than compressed, so the altered bytes stay readable
 * deflate data and only the two integrity checks fail.
 */
export function damagedIdatPng(): Buffer {
  const width = 400;
  const height = 300;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      rows.set([x % 256, y % 256, 128], y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const intact = deflateSync(rows, { level: 0 });
  const altered = Buffer.from(intact);
  // Two bytes at each of three places inside the first stored block's payload.
  for (const at of [96, 104, 112]) {
    altered[at] = (altered[at] as number) ^ 0xff;
    altered[at + 1] = (altered[at + 1] as number) ^ 0xff;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', altered, pngChunkChecksum('IDAT', intact)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
