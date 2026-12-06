import { describe, expect, it } from 'vitest';
import { encodeWav, RATE } from '../src/voice';

/** Batch 19: every recording leaves the browser as the one plain format the server takes. */
describe('the recording’s format', () => {
  it('is WAV, one channel, 16,000 samples a second, 16-bit, with each sample kept in range', async () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2, -2, 0.5]));
    const bytes = new DataView(await wav.arrayBuffer());
    const text = (at: number) =>
      String.fromCharCode(...[0, 1, 2, 3].map((i) => bytes.getUint8(at + i)));
    expect(wav.type).toBe('audio/wav');
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(bytes.getUint16(20, true)).toBe(1); // plain samples
    expect(bytes.getUint16(22, true)).toBe(1); // one channel
    expect(bytes.getUint32(24, true)).toBe(RATE);
    expect(bytes.getUint16(34, true)).toBe(16);
    expect(bytes.getUint32(40, true)).toBe(12);
    expect([0, 1, 2, 3, 4, 5].map((i) => bytes.getInt16(44 + i * 2, true))).toEqual([
      0, 32767, -32768, 32767, -32768, 16383,
    ]);
  });
});
