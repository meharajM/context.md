const PCM_SAMPLE_BYTES = 2;

/** Bounded volatile PCM timeline used to cut capture at the wake-word end. */
export class WakeWordPcmBuffer {
  private chunks: Array<{ startSample: number; data: Uint8Array }> = [];
  private sampleCount = 0;

  constructor(private readonly maximumSamples: number) {
    if (!Number.isInteger(maximumSamples) || maximumSamples <= 0) {
      throw new Error('Wake-word PCM capacity must be a positive whole number of samples');
    }
  }

  push(input: Uint8Array): number {
    const startSample = this.sampleCount;
    let data = input.slice();
    if (data.length % PCM_SAMPLE_BYTES !== 0) {
      data = data.subarray(0, data.length - 1);
    }
    if (data.length === 0) return startSample;

    const samples = data.length / PCM_SAMPLE_BYTES;
    this.sampleCount += samples;
    const retainedSamples = Math.min(samples, this.maximumSamples);
    const retainedStart = this.sampleCount - retainedSamples;
    if (samples > this.maximumSamples) {
      data = data.subarray(data.length - retainedSamples * PCM_SAMPLE_BYTES).slice();
      this.chunks = [{ startSample: retainedStart, data }];
      return startSample;
    }

    this.chunks.push({ startSample, data });
    this.trimOldSamples();
    return startSample;
  }

  snapshotFrom(firstSample: number): Uint8Array[] {
    const requestedSample = Number.isFinite(firstSample) ? Math.max(0, Math.floor(firstSample)) : this.sampleCount;
    const oldestRetainedSample = this.chunks[0]?.startSample ?? this.sampleCount;
    const startAt = Math.max(requestedSample, oldestRetainedSample);
    const result: Uint8Array[] = [];

    for (const chunk of this.chunks) {
      const chunkEnd = chunk.startSample + chunk.data.length / PCM_SAMPLE_BYTES;
      if (chunkEnd <= startAt) continue;
      const skipSamples = Math.max(0, startAt - chunk.startSample);
      result.push(chunk.data.subarray(skipSamples * PCM_SAMPLE_BYTES).slice());
    }
    return result;
  }

  reset(): void {
    this.chunks = [];
    this.sampleCount = 0;
  }

  get totalSamples(): number {
    return this.sampleCount;
  }

  get sizeInBytes(): number {
    return this.chunks.reduce((size, chunk) => size + chunk.data.length, 0);
  }

  private trimOldSamples(): void {
    const minimumSample = this.sampleCount - this.maximumSamples;
    while (this.chunks.length > 0) {
      const first = this.chunks[0];
      const firstEnd = first.startSample + first.data.length / PCM_SAMPLE_BYTES;
      if (firstEnd <= minimumSample) {
        this.chunks.shift();
        continue;
      }
      if (first.startSample < minimumSample) {
        const trimSamples = minimumSample - first.startSample;
        this.chunks[0] = {
          startSample: minimumSample,
          data: first.data.subarray(trimSamples * PCM_SAMPLE_BYTES).slice(),
        };
      }
      break;
    }
  }
}
