import { WakeWordPcmBuffer } from '../WakeWordPcmBuffer';

describe('WakeWordPcmBuffer', () => {
  it('returns only samples after the keyword boundary', () => {
    const buffer = new WakeWordPcmBuffer(16);
    buffer.push(new Uint8Array([1, 2, 3, 4])); // samples 0–1: before the keyword
    buffer.push(new Uint8Array([5, 6, 7, 8])); // samples 2–3: keyword
    buffer.push(new Uint8Array([9, 10, 11, 12])); // samples 4–5: dictated words

    const postTrigger = buffer.snapshotFrom(4);
    expect(Array.from(postTrigger.flatMap(chunk => Array.from(chunk)))).toEqual([9, 10, 11, 12]);
  });

  it('clamps an expired boundary to the oldest retained sample', () => {
    const buffer = new WakeWordPcmBuffer(4);
    buffer.push(new Uint8Array([1, 2, 3, 4, 5, 6]));
    buffer.push(new Uint8Array([7, 8, 9, 10]));

    expect(Array.from(buffer.snapshotFrom(0).flatMap(chunk => Array.from(chunk)))).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('copies input and snapshot bytes and clears volatile samples on reset', () => {
    const buffer = new WakeWordPcmBuffer(4);
    const input = new Uint8Array([1, 2, 3, 4]);
    buffer.push(input);
    input[0] = 99;
    const snapshot = buffer.snapshotFrom(0);
    snapshot[0][1] = 99;

    expect(Array.from(buffer.snapshotFrom(0)[0])).toEqual([1, 2, 3, 4]);
    buffer.reset();
    expect(buffer.totalSamples).toBe(0);
    expect(buffer.sizeInBytes).toBe(0);
    expect(buffer.snapshotFrom(0)).toEqual([]);
  });

  it('drops an incomplete PCM sample', () => {
    const buffer = new WakeWordPcmBuffer(4);
    buffer.push(new Uint8Array([1, 2, 3]));

    expect(buffer.totalSamples).toBe(1);
    expect(Array.from(buffer.snapshotFrom(0)[0])).toEqual([1, 2]);
  });
});
