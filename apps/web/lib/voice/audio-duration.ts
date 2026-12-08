/**
 * Reads how long an uploaded recording plays, from the bytes a decoder will
 * actually decode, so a caller-chosen bitrate cannot change what the free voice
 * allowance is charged. Container metadata (a WebM Duration, an Ogg granule
 * position, an MP4 header duration) is caller-written and may understate the
 * audio, so it only ever raises the figure: Opus length comes from each
 * packet's TOC byte, AAC length from its frame count and its decoder
 * configuration, PCM length from its sample layout. Every read is bounded and
 * any malformed, truncated or unsupported input returns null, which the caller
 * must treat as unknown.
 */

const OPUS_SAMPLE_RATE = 48_000;
const OPUS_MAX_PACKET_SAMPLES = 5_760;
const AAC_FRAME_SAMPLES = 1_024;
const MAX_STEPS = 4_000_000;
const MAX_PLAUSIBLE_SECONDS = 10_000_000;

const AAC_SAMPLE_RATES = [
  96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000,
  7_350,
] as const;
const AAC_LONG_FRAME_OBJECT_TYPES = new Set([1, 2, 3, 4, 5, 29]);

class Unreadable extends Error {}

function fail(): never {
  throw new Unreadable();
}

class Budget {
  private steps = 0;
  step(): void {
    this.steps += 1;
    if (this.steps > MAX_STEPS) fail();
  }
}

function ascii(bytes: Uint8Array, at: number, text: string): boolean {
  if (at < 0 || at + text.length > bytes.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[at + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function plausible(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0 && seconds < MAX_PLAUSIBLE_SECONDS ? seconds : 0;
}

/** Samples at 48 kHz one Opus packet decodes to (RFC 6716, section 3.1), or null when invalid. */
export function opusPacketSamples(packet: Uint8Array): number | null {
  return opusSamples(packet[0], packet[1], packet.length);
}

function opusSamples(
  toc: number | undefined,
  second: number | undefined,
  length: number,
): number | null {
  if (length === 0 || toc === undefined) return length === 0 ? 0 : null;
  const config = toc >> 3;
  const frameSamples =
    config < 12
      ? [480, 960, 1_920, 2_880][config % 4]!
      : config < 16
        ? [480, 960][config % 2]!
        : [120, 240, 480, 960][config % 4]!;
  const code = toc & 0x03;
  let frames: number;
  if (code === 0) frames = 1;
  else if (code === 1 || code === 2) frames = 2;
  else {
    if (length < 2 || second === undefined) return null;
    frames = second & 0x3f;
    if (frames === 0) return null;
  }
  const samples = frames * frameSamples;
  return samples > OPUS_MAX_PACKET_SAMPLES ? null : samples;
}

function oggOpusSeconds(bytes: Uint8Array, budget: Budget): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;
  let serial: number | null = null;
  let preSkip = 0;
  let packetIndex = 0;
  let packetHead: number[] = [];
  let packetLength = 0;
  let decodedSamples = 0;
  let maxGranule = 0;

  while (pos < bytes.length) {
    budget.step();
    if (!ascii(bytes, pos, 'OggS') || pos + 27 > bytes.length) fail();
    const headerType = bytes[pos + 5]!;
    const granuleLow = view.getUint32(pos + 6, true);
    const granuleHigh = view.getUint32(pos + 10, true);
    const pageSerial = view.getUint32(pos + 14, true);
    const segments = bytes[pos + 26]!;
    const tableStart = pos + 27;
    let dataPos = tableStart + segments;
    if (dataPos > bytes.length) fail();

    if (serial === null) {
      if ((headerType & 0x02) === 0 || !ascii(bytes, dataPos, 'OpusHead')) fail();
      if (dataPos + 12 > bytes.length) fail();
      serial = pageSerial;
    }
    const ours = pageSerial === serial;
    for (let index = 0; index < segments; index += 1) {
      budget.step();
      const lacing = bytes[tableStart + index]!;
      if (dataPos + lacing > bytes.length) fail();
      if (ours) {
        for (let at = 0; at < lacing && packetHead.length < 12; at += 1) {
          packetHead.push(bytes[dataPos + at]!);
        }
        packetLength += lacing;
        if (lacing < 255) {
          const head = Uint8Array.from(packetHead);
          if (packetIndex === 0) {
            if (!ascii(head, 0, 'OpusHead')) fail();
            preSkip = head[10]! | (head[11]! << 8);
          } else if (packetIndex >= 2) {
            const samples = opusSamples(head[0], head[1], packetLength);
            if (samples === null) fail();
            decodedSamples += samples;
          }
          packetIndex += 1;
          packetHead = [];
          packetLength = 0;
        }
      }
      dataPos += lacing;
    }
    if (ours && !(granuleLow === 0xffffffff && granuleHigh === 0xffffffff)) {
      maxGranule = Math.max(maxGranule, granuleHigh * 2 ** 32 + granuleLow);
    }
    pos = dataPos;
  }
  if (packetIndex < 2) fail();
  return Math.max(decodedSamples, maxGranule) / OPUS_SAMPLE_RATE - preSkip / OPUS_SAMPLE_RATE;
}

interface Vint {
  value: number;
  length: number;
  unknown: boolean;
}

function readVint(bytes: Uint8Array, at: number, keepMarker: boolean): Vint {
  if (at >= bytes.length) fail();
  const first = bytes[at]!;
  if (first === 0) fail();
  let length = 1;
  while ((first & (0x80 >> (length - 1))) === 0) length += 1;
  if (length > 8 || at + length > bytes.length || (keepMarker && length > 4)) fail();
  let value = keepMarker ? first : first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let index = 1; index < length; index += 1) {
    const next = bytes[at + index]!;
    value = value * 256 + next;
    if (next !== 0xff) allOnes = false;
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

function readUint(bytes: Uint8Array, at: number, size: number): number {
  if (size < 1 || size > 8 || at + size > bytes.length) fail();
  let value = 0;
  for (let index = 0; index < size; index += 1) value = value * 256 + bytes[at + index]!;
  return value;
}

interface Element {
  id: number;
  dataStart: number;
  end: number | null;
}

function readElement(bytes: Uint8Array, at: number, limit: number): Element {
  const id = readVint(bytes, at, true);
  const size = readVint(bytes, at + id.length, false);
  const dataStart = at + id.length + size.length;
  if (size.unknown) return { id: id.value, dataStart, end: null };
  const end = dataStart + size.value;
  if (end > limit) fail();
  return { id: id.value, dataStart, end };
}

const EBML_HEADER = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TIMECODE_SCALE = 0x2ad7b1;
const DURATION = 0x4489;
const TRACKS = 0x1654ae6b;
const TRACK_ENTRY = 0xae;
const TRACK_NUMBER = 0xd7;
const CODEC_ID = 0x86;
const CLUSTER = 0x1f43b675;
const CLUSTER_TIMECODE = 0xe7;
const SIMPLE_BLOCK = 0xa3;
const BLOCK_GROUP = 0xa0;
const BLOCK = 0xa1;
const CLUSTER_CHILDREN = new Set([CLUSTER_TIMECODE, SIMPLE_BLOCK, BLOCK_GROUP, 0xa7, 0xab, 0x5854]);

function webmOpusSeconds(bytes: Uint8Array, budget: Budget): number {
  const header = readElement(bytes, 0, bytes.length);
  if (header.id !== EBML_HEADER || header.end === null) fail();
  const segment = readElement(bytes, header.end, bytes.length);
  if (segment.id !== SEGMENT) fail();
  const segmentEnd = segment.end ?? bytes.length;

  let timecodeScale = 1_000_000;
  let declaredDuration = 0;
  const opusTracks = new Set<number>();
  const samplesByTrack = new Map<number, number>();
  let maxTimecode = 0;

  const readBlock = (start: number, end: number, clusterTimecode: number) => {
    const track = readVint(bytes, start, false);
    const flagsAt = start + track.length + 2;
    if (flagsAt >= end) fail();
    const relative =
      (((bytes[start + track.length]! << 8) | bytes[start + track.length + 1]!) << 16) >> 16;
    if ((bytes[flagsAt]! & 0x06) !== 0) fail();
    const samples = opusPacketSamples(bytes.subarray(flagsAt + 1, end));
    if (samples === null) fail();
    samplesByTrack.set(track.value, (samplesByTrack.get(track.value) ?? 0) + samples);
    maxTimecode = Math.max(maxTimecode, clusterTimecode + relative);
  };

  let pos = segment.dataStart;
  while (pos < segmentEnd) {
    budget.step();
    const element = readElement(bytes, pos, segmentEnd);
    if (element.id === CLUSTER) {
      const clusterEnd = element.end ?? segmentEnd;
      let clusterTimecode = 0;
      let at = element.dataStart;
      while (at < clusterEnd) {
        budget.step();
        const child = readElement(bytes, at, clusterEnd);
        if (element.end === null && !CLUSTER_CHILDREN.has(child.id)) break;
        if (child.end === null) fail();
        if (child.id === CLUSTER_TIMECODE) {
          clusterTimecode = readUint(bytes, child.dataStart, child.end - child.dataStart);
        } else if (child.id === SIMPLE_BLOCK) {
          readBlock(child.dataStart, child.end, clusterTimecode);
        } else if (child.id === BLOCK_GROUP) {
          let inner = child.dataStart;
          while (inner < child.end) {
            budget.step();
            const part = readElement(bytes, inner, child.end);
            if (part.end === null) fail();
            if (part.id === BLOCK) readBlock(part.dataStart, part.end, clusterTimecode);
            inner = part.end;
          }
        }
        at = child.end;
      }
      pos = element.end ?? at;
      continue;
    }
    if (element.end === null) fail();
    if (element.id === INFO) {
      let at = element.dataStart;
      while (at < element.end) {
        budget.step();
        const child = readElement(bytes, at, element.end);
        if (child.end === null) fail();
        const size = child.end - child.dataStart;
        if (child.id === TIMECODE_SCALE) timecodeScale = readUint(bytes, child.dataStart, size);
        if (child.id === DURATION && (size === 4 || size === 8)) {
          const view = new DataView(bytes.buffer, bytes.byteOffset + child.dataStart, size);
          declaredDuration = size === 4 ? view.getFloat32(0) : view.getFloat64(0);
        }
        at = child.end;
      }
    } else if (element.id === TRACKS) {
      let at = element.dataStart;
      while (at < element.end) {
        budget.step();
        const entry = readElement(bytes, at, element.end);
        if (entry.end === null) fail();
        if (entry.id === TRACK_ENTRY) {
          let number: number | null = null;
          let opus = false;
          let inner = entry.dataStart;
          while (inner < entry.end) {
            budget.step();
            const field = readElement(bytes, inner, entry.end);
            if (field.end === null) fail();
            if (field.id === TRACK_NUMBER) {
              number = readUint(bytes, field.dataStart, field.end - field.dataStart);
            }
            if (field.id === CODEC_ID) opus = ascii(bytes, field.dataStart, 'A_OPUS');
            inner = field.end;
          }
          if (opus && number !== null) opusTracks.add(number);
        }
        at = entry.end;
      }
    }
    pos = element.end;
  }

  if (opusTracks.size !== 1) fail();
  const [track] = [...opusTracks];
  const decoded = (samplesByTrack.get(track!) ?? 0) / OPUS_SAMPLE_RATE;
  if (decoded === 0) fail();
  const scaleSeconds = timecodeScale / 1e9;
  return Math.max(
    decoded,
    plausible(declaredDuration * scaleSeconds),
    plausible(maxTimecode * scaleSeconds),
  );
}

interface Box {
  type: string;
  dataStart: number;
  end: number;
}

function readBox(bytes: Uint8Array, view: DataView, at: number, limit: number): Box {
  if (at + 8 > limit) fail();
  let size = view.getUint32(at);
  const type = String.fromCharCode(bytes[at + 4]!, bytes[at + 5]!, bytes[at + 6]!, bytes[at + 7]!);
  let header = 8;
  if (size === 1) {
    if (at + 16 > limit) fail();
    size = view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12);
    header = 16;
  } else if (size === 0) {
    size = limit - at;
  }
  if (size < header || at + size > limit) fail();
  return { type, dataStart: at + header, end: at + size };
}

function children(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  budget: Budget,
): Box[] {
  const boxes: Box[] = [];
  let at = start;
  while (at < end) {
    budget.step();
    const box = readBox(bytes, view, at, end);
    boxes.push(box);
    at = box.end;
  }
  return boxes;
}

function headerDuration(view: DataView, box: Box): number {
  const version = view.getUint8(box.dataStart);
  const at = box.dataStart;
  if (version === 0) {
    if (at + 20 > box.end) fail();
    const timescale = view.getUint32(at + 12);
    return timescale > 0 ? plausible(view.getUint32(at + 16) / timescale) : 0;
  }
  if (at + 32 > box.end) fail();
  const timescale = view.getUint32(at + 20);
  const duration = view.getUint32(at + 24) * 2 ** 32 + view.getUint32(at + 28);
  return timescale > 0 ? plausible(duration / timescale) : 0;
}

function readDescriptorLength(bytes: Uint8Array, at: number): { length: number; next: number } {
  let length = 0;
  for (let index = 0; index < 4; index += 1) {
    if (at + index >= bytes.length) fail();
    const byte = bytes[at + index]!;
    length = (length << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) return { length, next: at + index + 1 };
  }
  fail();
}

/** Core sample rate of an AAC stream from its esds box, or a failure. */
function aacCoreRate(bytes: Uint8Array, esds: Box): number {
  let at = esds.dataStart + 4;
  if (bytes[at] !== 0x03) fail();
  at = readDescriptorLength(bytes, at + 1).next;
  if (at + 3 > esds.end) fail();
  const flags = bytes[at + 2]!;
  at += 3;
  if (flags & 0x80) at += 2;
  if (flags & 0x40) at += 1 + (bytes[at] ?? fail());
  if (flags & 0x20) at += 2;
  if (bytes[at] !== 0x04) fail();
  at = readDescriptorLength(bytes, at + 1).next + 13;
  if (bytes[at] !== 0x05) fail();
  const config = readDescriptorLength(bytes, at + 1);
  at = config.next;
  if (config.length < 2 || at + config.length > esds.end) fail();

  let bit = 0;
  const read = (count: number): number => {
    let value = 0;
    for (let index = 0; index < count; index += 1) {
      const byteAt = at + (bit >> 3);
      if (byteAt >= at + config.length) fail();
      value = value * 2 + ((bytes[byteAt]! >> (7 - (bit & 7))) & 1);
      bit += 1;
    }
    return value;
  };
  let objectType = read(5);
  if (objectType === 31) objectType = 32 + read(6);
  if (!AAC_LONG_FRAME_OBJECT_TYPES.has(objectType)) fail();
  const rateIndex = read(4);
  const rate = rateIndex === 15 ? read(24) : AAC_SAMPLE_RATES[rateIndex];
  if (!rate) fail();
  return rate;
}

function mp4AacSeconds(bytes: Uint8Array, budget: Budget): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const moov = children(bytes, view, 0, bytes.length, budget).find((box) => box.type === 'moov');
  if (!moov) fail();
  const find = (boxes: Box[], type: string) => boxes.find((box) => box.type === type);
  const moovBoxes = children(bytes, view, moov.dataStart, moov.end, budget);
  const mvhd = find(moovBoxes, 'mvhd');
  let best = 0;
  let audioFound = false;
  for (const trak of moovBoxes.filter((box) => box.type === 'trak')) {
    const mdia = find(children(bytes, view, trak.dataStart, trak.end, budget), 'mdia');
    if (!mdia) continue;
    const mdiaBoxes = children(bytes, view, mdia.dataStart, mdia.end, budget);
    const hdlr = find(mdiaBoxes, 'hdlr');
    if (!hdlr || !ascii(bytes, hdlr.dataStart + 8, 'soun')) continue;
    const mdhd = find(mdiaBoxes, 'mdhd');
    const minf = find(mdiaBoxes, 'minf');
    if (!mdhd || !minf) fail();
    const stbl = find(children(bytes, view, minf.dataStart, minf.end, budget), 'stbl');
    if (!stbl) fail();
    const stblBoxes = children(bytes, view, stbl.dataStart, stbl.end, budget);
    const stsd = find(stblBoxes, 'stsd');
    const stsz = find(stblBoxes, 'stsz');
    if (!stsd || !stsz || stsz.dataStart + 12 > stsz.end) fail();
    const entries = children(bytes, view, stsd.dataStart + 8, stsd.end, budget);
    const mp4a = entries.length === 1 && entries[0]!.type === 'mp4a' ? entries[0]! : fail();
    if (mp4a.dataStart + 28 > mp4a.end || view.getUint16(mp4a.dataStart + 8) !== 0) fail();
    const esds = find(children(bytes, view, mp4a.dataStart + 28, mp4a.end, budget), 'esds');
    if (!esds) fail();
    const frames = view.getUint32(stsz.dataStart + 8);
    const decoded = (frames * AAC_FRAME_SAMPLES) / aacCoreRate(bytes, esds);
    best = Math.max(best, decoded, headerDuration(view, mdhd));
    audioFound = true;
  }
  if (!audioFound) fail();
  return Math.max(best, mvhd ? headerDuration(view, mvhd) : 0);
}

const WAVE_PCM = 0x0001;
const WAVE_FLOAT = 0x0003;
const WAVE_ALAW = 0x0006;
const WAVE_MULAW = 0x0007;
const WAVE_EXTENSIBLE = 0xfffe;

function wavSeconds(bytes: Uint8Array, budget: Budget): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  let bytesPerSecond: number | null = null;
  while (pos + 8 <= bytes.length) {
    budget.step();
    const declared = view.getUint32(pos + 4, true);
    const dataStart = pos + 8;
    if (ascii(bytes, pos, 'fmt ')) {
      if (dataStart + 16 > bytes.length || declared < 16) fail();
      const format = view.getUint16(dataStart, true);
      const channels = view.getUint16(dataStart + 2, true);
      const sampleRate = view.getUint32(dataStart + 4, true);
      const bits = view.getUint16(dataStart + 14, true);
      if (channels < 1 || channels > 8 || sampleRate < 1_000 || sampleRate > 384_000) fail();
      if (format === WAVE_PCM || format === WAVE_FLOAT || format === WAVE_EXTENSIBLE) {
        if (![8, 16, 24, 32, 64].includes(bits)) fail();
        bytesPerSecond = sampleRate * channels * (bits / 8);
      } else if (format === WAVE_ALAW || format === WAVE_MULAW) {
        bytesPerSecond = sampleRate * channels;
      } else {
        fail();
      }
    } else if (ascii(bytes, pos, 'data')) {
      if (bytesPerSecond === null) fail();
      return Math.min(declared, bytes.length - dataStart) / bytesPerSecond;
    }
    pos = dataStart + declared + (declared % 2);
  }
  fail();
}

/**
 * Seconds of audio the recording decodes to, or null when its format is not
 * one read here (MP3, FLAC and others) or its structure cannot be trusted.
 */
export function measureAudioSeconds(bytes: Uint8Array): number | null {
  const budget = new Budget();
  try {
    let seconds: number;
    if (ascii(bytes, 0, 'OggS')) seconds = oggOpusSeconds(bytes, budget);
    else if (readUint(bytes, 0, 4) === EBML_HEADER) seconds = webmOpusSeconds(bytes, budget);
    else if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WAVE'))
      seconds = wavSeconds(bytes, budget);
    else if (ascii(bytes, 4, 'ftyp')) seconds = mp4AacSeconds(bytes, budget);
    else return null;
    return plausible(seconds) > 0 ? seconds : null;
  } catch (error) {
    if (error instanceof Unreadable || error instanceof RangeError) return null;
    throw error;
  }
}
