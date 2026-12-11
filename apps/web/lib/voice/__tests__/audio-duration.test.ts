import { describe, expect, it } from 'vitest';

import { measureAudioSeconds } from '../audio-duration';
import { OPUS_PRE_SKIP, m4aAac, oggOpus, wav, webmOpus } from './audio-fixtures';

const MINUTE_OF_20MS_PACKETS = 3_000;
const LOW_BITRATE_OPUS_PACKET = 15;
const HONEST_32KBPS_OPUS_PACKET = 80;

describe('the decoded length of an uploaded recording', () => {
  it('reads a MediaRecorder WebM at its true length, however low its bitrate', () => {
    const lowBitrate = webmOpus({
      packets: MINUTE_OF_20MS_PACKETS,
      packetBytes: LOW_BITRATE_OPUS_PACKET,
    });
    const honest = webmOpus({
      packets: MINUTE_OF_20MS_PACKETS,
      packetBytes: HONEST_32KBPS_OPUS_PACKET,
    });

    expect(lowBitrate.length / 60).toBeLessThan(2_000);
    expect(measureAudioSeconds(lowBitrate)).toBeCloseTo(60, 3);
    expect(honest.length / 60).toBeGreaterThan(4_000);
    expect(measureAudioSeconds(honest)).toBeCloseTo(60, 3);
  });

  it('does not trust a WebM Duration that understates the audio', () => {
    const forged = webmOpus({
      packets: MINUTE_OF_20MS_PACKETS,
      packetBytes: LOW_BITRATE_OPUS_PACKET,
      declaredDurationMs: 100,
    });
    expect(measureAudioSeconds(forged)).toBeCloseTo(60, 3);
  });

  it('lets a WebM Duration raise the length, never lower it', () => {
    const declared = webmOpus({ packets: 50, packetBytes: 20, declaredDurationMs: 5_000 });
    expect(measureAudioSeconds(declared)).toBeCloseTo(5, 3);
  });

  it('reads an Ogg Opus file from its packets less the pre-skip', () => {
    const ogg = oggOpus({ packets: 500, packetBytes: LOW_BITRATE_OPUS_PACKET });
    expect(measureAudioSeconds(ogg)).toBeCloseTo(10 - OPUS_PRE_SKIP / 48_000, 5);
  });

  it('does not trust an Ogg granule position that understates the audio', () => {
    const forged = oggOpus({ packets: 500, packetBytes: 20, granuleOverride: 960 });
    expect(measureAudioSeconds(forged)).toBeCloseTo(10 - OPUS_PRE_SKIP / 48_000, 5);
  });

  it('reads an M4A file from its AAC frame count and decoder sample rate', () => {
    const m4a = m4aAac({ frames: 470, sampleRate: 48_000, frameBytes: 40 });
    expect(measureAudioSeconds(m4a)).toBeCloseTo((470 * 1_024) / 48_000, 2);
  });

  it('does not trust M4A header durations that understate the frames', () => {
    const forged = m4aAac({ frames: 470, sampleRate: 16_000, frameBytes: 10, headerSeconds: 1 });
    expect(measureAudioSeconds(forged)).toBeCloseTo((470 * 1_024) / 16_000, 5);
  });

  it('reads PCM and G.711 WAV from their sample layout', () => {
    expect(
      measureAudioSeconds(
        wav({ format: 1, sampleRate: 16_000, channels: 1, bits: 16, dataBytes: 64_000 }),
      ),
    ).toBeCloseTo(2, 5);
    expect(
      measureAudioSeconds(
        wav({ format: 7, sampleRate: 8_000, channels: 1, bits: 8, dataBytes: 16_000 }),
      ),
    ).toBeCloseTo(2, 5);
  });

  it('reads a compressed codec inside RIFF as unknown', () => {
    expect(
      measureAudioSeconds(
        wav({ format: 0x55, sampleRate: 16_000, channels: 1, bits: 16, dataBytes: 4_000 }),
      ),
    ).toBeNull();
  });

  it('treats a truncated, laced or malformed file as unknown', () => {
    const webm = webmOpus({ packets: 100, packetBytes: 20 });
    expect(measureAudioSeconds(webm.subarray(0, webm.length - 7))).toBeNull();
    expect(
      measureAudioSeconds(webmOpus({ packets: 100, packetBytes: 20, laced: true })),
    ).toBeNull();

    const ogg = oggOpus({ packets: 100, packetBytes: 20 });
    expect(measureAudioSeconds(ogg.subarray(0, ogg.length - 3))).toBeNull();

    const m4a = m4aAac({ frames: 100, sampleRate: 48_000, frameBytes: 10 });
    const oversized = m4a.slice();
    new DataView(oversized.buffer).setUint32(24, 0x7fffffff);
    expect(measureAudioSeconds(oversized)).toBeNull();

    const hugeSize = Uint8Array.of(
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x01,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0xfe,
    );
    expect(measureAudioSeconds(hugeSize)).toBeNull();
    expect(measureAudioSeconds(Uint8Array.of(0x1a, 0x45))).toBeNull();
  });

  it('leaves MP3 and other formats it does not read as unknown', () => {
    expect(measureAudioSeconds(Uint8Array.of(0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0))).toBeNull();
    expect(measureAudioSeconds(Uint8Array.of(0x66, 0x4c, 0x61, 0x43, 0, 0, 0, 0))).toBeNull();
  });
});
