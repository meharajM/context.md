import { NativeModules, Platform } from 'react-native';
import { Buffer } from 'buffer';
import RNFS from 'react-native-fs';

// @ts-ignore
import { initWhisper } from '../../../node_modules/whisper.rn/lib/module/index';
// @ts-ignore
import { AudioPcmStreamAdapter } from '../../../node_modules/whisper.rn/lib/module/realtime-transcription/adapters/AudioPcmStreamAdapter';
// @ts-ignore
import { WavFileWriter } from '../../../node_modules/whisper.rn/lib/module/utils/WavFileWriter';
import { AudioEngine, AudioReadiness, TranscriptionResult } from './index';
import {
  downloadWhisperModel as installWhisperModel,
  getWhisperModelPath,
  isWhisperModelInstalled,
  type WhisperModelDownloadProgress,
} from './whisperModelManager';
import {
  acknowledgeRecording, describeRecording, recordingNoteId, recoverRecordings,
  repairRecordingHeader, RetainedRecordingCallback, RECORDING_PCM_FORMAT,
} from '../../shared/audio/recordingRecovery';
import {
  isAppOwnedCaptureAudioPath,
  isAppOwnedRetainedAudioPath,
  normalizeLocalAudioPath,
  RETAINED_AUDIO_DIRECTORY,
} from '../../shared/audio/retainedAudio';
import { requestAudioPermissions, requestRecordingNotificationPermission } from '../../shared/utils/permissions';
import { WakeWordPcmBuffer } from './WakeWordPcmBuffer';

const NativeEventEmitterModule = require('react-native/Libraries/EventEmitter/NativeEventEmitter');
const NativeEventEmitterClass = NativeEventEmitterModule?.default ?? NativeEventEmitterModule;
const WAKE_WORD_PCM_RATE = 16000;

const NON_SPEECH_SEGMENT_REGEX = /(?:\[|\()\s*(?:silence|blank(?:[_\s]+audio)?|pause|music(?:[_\s]+playing)?|sound|noise|buzzing|applause|laughter|inaudible|wind(?:\s+(?:blowing|howling))?)\s*(?:\]|\))/gi;
const SENTENCE_SPLIT_REGEX = /(?<=[.!?])\s+/;

export class AudioEngineImpl implements AudioEngine {
  private whisperContext: any = null;
  private isRecording = false;
  private latestError: string | null = null;
  private currentAudioFilePath: string | null = null;
  private currentAudioStream: any = null;
  private acceptingAudio = false;
  private recoveryPromise: Promise<number> | null = null;
  private currentWavWriter: any = null;
  private androidRecordingServiceStarted = false;
  private pendingAudioWrites: Promise<void> = Promise.resolve();
  private wakeWordListening = false;
  private wakeWordRequested = false;
  private wakeWordPromoting = false;
  private wakeWordRuntimeStarted = false;
  private wakeWordEventSubscription: { remove: () => void } | null = null;
  private wakeWordPcmQueue: Promise<void> = Promise.resolve();
  private wakeWordQueuedChunks = 0;
  private wakeWordBuffer = new WakeWordPcmBuffer(WAKE_WORD_PCM_RATE * 4);
  private wakeWordHandoffBuffer = new WakeWordPcmBuffer(WAKE_WORD_PCM_RATE * 10);
  private wakeWordCaptureError: ((error: string) => void) | null = null;
  private currentCaptureWasWakeTriggered = false;
  private captureInputLabel: string | null = null;
  private onWakeDetected: (() => Promise<boolean | void>) | null = null;
  private readiness: AudioReadiness = {
    transcriptionReady: false,
    wakeWordReady: false,
    missingModels: [],
    errors: [],
  };

  private WHISPER_MODEL = Platform.OS === 'ios'
    ? `${RNFS.MainBundlePath}/whisper-tiny.en.bin`
    : getWhisperModelPath();

  private readonly STOP_TIMEOUT_MS = 12000;
  private readonly TRANSCRIBE_OPTIONS = {
    language: 'en',
    maxThreads: 1,
    nProcessors: 1,
    maxContext: 0,
    beamSize: 1,
    bestOf: 1,
    temperature: 0,
    temperatureInc: 0.2,
    tokenTimestamps: false,
    prompt: 'Short personal notes, reminders, errands, dates, and times in plain English.',
  } as const;

  private async ensureWhisperContext(): Promise<boolean> {
    if (this.whisperContext) {
      return true;
    }

    const readiness = await this.initializeModels();
    return readiness.transcriptionReady && this.whisperContext != null;
  }

  async initializeModels(): Promise<AudioReadiness> {
    const missingModels: string[] = [];
    const errors: string[] = [];

    if (!this.whisperContext) {
      try {
        if (Platform.OS === 'ios') {
          console.log('[AudioEngine] MainBundlePath:', RNFS.MainBundlePath);
          console.log('[AudioEngine] Resolved WHISPER_MODEL path:', this.WHISPER_MODEL);
          const whisperExists = await RNFS.exists(this.WHISPER_MODEL);
          console.log('[AudioEngine] whisper-tiny.en.bin exists?', whisperExists);
          if (whisperExists) {
            try {
              const stat = await RNFS.stat(this.WHISPER_MODEL);
              console.log('[AudioEngine] whisper file size:', stat.size, 'bytes');
            } catch (statErr) {
              console.log('[AudioEngine] stat failed (non-fatal):', statErr);
            }
            console.log('[AudioEngine] Calling initWhisper...');
            this.whisperContext = await initWhisper({
              filePath: this.WHISPER_MODEL,
              useGpu: false,
              useCoreMLIos: false,
            });
            console.log('[AudioEngine] Whisper engine ready (iOS real device).');
          } else {
            console.log('[AudioEngine] Whisper model NOT found at path:', this.WHISPER_MODEL);
            // Try listing bundle contents to diagnose
            try {
              const bundleFiles = await RNFS.readDir(RNFS.MainBundlePath);
              const binFiles = bundleFiles
                .filter(f => f.name.endsWith('.bin') || f.name.includes('whisper'))
                .map(f => `${f.name} (${f.size} bytes)`);
              console.log('[AudioEngine] .bin / whisper files in bundle:', binFiles.length > 0 ? binFiles.join(', ') : 'NONE');
            } catch (listErr) {
              console.log('[AudioEngine] Could not list bundle:', listErr);
            }
            missingModels.push(this.WHISPER_MODEL);
          }
        } else {
          if (!(await isWhisperModelInstalled())) {
            missingModels.push(this.WHISPER_MODEL);
          } else {
            this.whisperContext = await initWhisper({
              filePath: this.WHISPER_MODEL,
              useGpu: false,
              useCoreMLIos: false,
            });
            console.log('Whisper engine ready (Android app storage).');
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(message);
        console.error('[AudioEngine] whisper init CRASHED:', message, error);
      }
    }

    let wakeWordReady = false;
    const wakeWordSpotter = NativeModules.WakeWordSpotter;
    if (typeof wakeWordSpotter?.isAvailable === 'function') {
      try {
        wakeWordReady = Boolean(await wakeWordSpotter.isAvailable());
        if (!wakeWordReady) missingModels.push('wakeword model assets');
      } catch {
        missingModels.push('wakeword model assets');
      }
    } else {
      missingModels.push('native wake-word spotter');
    }

    this.readiness = {
      transcriptionReady: this.whisperContext != null,
      wakeWordReady,
      missingModels,
      errors,
    };

    return { ...this.readiness };
  }

  getReadiness(): AudioReadiness {
    return { ...this.readiness };
  }

  async downloadWhisperModel(
    onProgress?: (update: WhisperModelDownloadProgress) => void,
  ): Promise<AudioReadiness> {
    if (Platform.OS === 'android') {
      await installWhisperModel(onProgress);
    }
    return this.initializeModels();
  }

  async startWakeWordDetection(onDetected: () => Promise<boolean | void>): Promise<void> {
    if (!this.readiness.wakeWordReady || this.wakeWordListening) {
      return;
    }
    if (this.isRecording || this.currentAudioStream) {
      throw new Error('Microphone is already in use');
    }

    const spotter = NativeModules.WakeWordSpotter;
    if (!spotter || typeof spotter.prepare !== 'function' ||
      typeof spotter.start !== 'function' || typeof spotter.acceptAudio !== 'function') {
      throw new Error('Native wake-word spotter is unavailable');
    }
    if (!(await requestAudioPermissions())) {
      throw new Error('Microphone access is required for foreground wake-word detection');
    }
    this.onWakeDetected = onDetected;
    this.wakeWordRequested = true;
    this.wakeWordPromoting = false;
    this.wakeWordBuffer.reset();
    this.wakeWordHandoffBuffer.reset();
    this.wakeWordPcmQueue = Promise.resolve();
    this.wakeWordQueuedChunks = 0;

    try {
      const prepared = await spotter.prepare();
      if (!prepared) throw new Error('Wake-word model could not be prepared');
      if (typeof NativeEventEmitterClass !== 'function') {
        throw new Error('Wake-word event bridge is unavailable');
      }
      this.wakeWordEventSubscription = new NativeEventEmitterClass(spotter)
        .addListener('WakeWordDetected', (event: { keyword?: string; keywordEndSampleIndex?: number | null }) => {
          void this.handleWakeWordDetected(event);
        });
      this.wakeWordRuntimeStarted = true;
      await spotter.start();

      const audioStream = new AudioPcmStreamAdapter();
      this.currentAudioStream = audioStream;
      audioStream.onData((streamData: { data: Uint8Array }) => this.handleWakeWordPcm(streamData.data));
      audioStream.onError((error: unknown) => this.handleWakeWordStreamError(error));
      await audioStream.initialize({
        sampleRate: WAKE_WORD_PCM_RATE,
        channels: 1,
        bitsPerSample: 16,
        audioSource: 6,
        bufferSize: 16 * 1024,
      });
      this.wakeWordListening = true;
      await audioStream.start();
      console.log('KWS: Listening for "Remember" in the foreground.');
    } catch (error) {
      this.wakeWordRequested = false;
      this.wakeWordListening = false;
      this.wakeWordPromoting = false;
      await this.stopWakeWordRuntime();
      await this.releaseRecordingResources();
      this.wakeWordBuffer.reset();
      this.wakeWordHandoffBuffer.reset();
      throw error;
    }
  }

  async stopWakeWordDetection(): Promise<void> {
    this.wakeWordRequested = false;
    this.onWakeDetected = null;
    this.wakeWordListening = false;
    if (!this.isRecording) {
      this.wakeWordPromoting = false;
      await this.stopWakeWordRuntime();
      await this.releaseRecordingResources();
      this.wakeWordBuffer.reset();
      this.wakeWordHandoffBuffer.reset();
    }
  }

  private handleWakeWordPcm(data: Uint8Array): void {
    const chunk = data.slice();
    if (chunk.length === 0) return;

    if (this.wakeWordListening) {
      this.wakeWordBuffer.push(chunk);
      if (this.wakeWordQueuedChunks >= 8) {
        void this.failWakeWordListening(new Error('Wake-word decoder could not keep up with microphone audio'));
        return;
      }

      const pcmBase64 = Buffer.from(chunk).toString('base64');
      this.wakeWordQueuedChunks += 1;
      this.wakeWordPcmQueue = this.wakeWordPcmQueue
        .then(() => NativeModules.WakeWordSpotter.acceptAudio(pcmBase64))
        .catch(error => this.failWakeWordListening(error))
        .finally(() => { this.wakeWordQueuedChunks = Math.max(0, this.wakeWordQueuedChunks - 1); });
      return;
    }

    if (this.wakeWordPromoting) {
      this.wakeWordHandoffBuffer.push(chunk);
      return;
    }

    if (!this.acceptingAudio || !this.currentWavWriter) return;
    const writer = this.currentWavWriter;
    this.pendingAudioWrites = this.pendingAudioWrites
      .then(() => writer.appendAudioData(chunk))
      .catch(error => this.handleWakeWordStreamError(error));
  }

  private async handleWakeWordDetected(event?: { keyword?: string; keywordEndSampleIndex?: number | null }): Promise<void> {
    if (!this.wakeWordListening || !this.onWakeDetected) return;

    this.wakeWordListening = false;
    this.wakeWordPromoting = true;
    this.wakeWordHandoffBuffer.reset();
    const keywordEndSample = Number.isFinite(event?.keywordEndSampleIndex)
      ? Number(event?.keywordEndSampleIndex)
      : this.wakeWordBuffer.totalSamples;
    this.wakeWordBuffer.snapshotFrom(keywordEndSample)
      .forEach(chunk => this.wakeWordHandoffBuffer.push(chunk));
    this.wakeWordEventSubscription?.remove();
    this.wakeWordEventSubscription = null;
    await this.stopWakeWordRuntime();

    try {
      const onDetected = this.onWakeDetected;
      const accepted = await onDetected();
      if (accepted === false || !this.isRecording || !this.acceptingAudio) {
        await this.discardWakeWordCapture();
      }
    } catch (error) {
      await this.discardWakeWordCapture();
      console.error('[AudioEngine] Wake-word capture handoff failed:', error);
    }
  }

  /** Clear volatile listener PCM and discard any stream if the store declines a wake event. */
  private async discardWakeWordCapture(): Promise<void> {
    const audioFilePath = this.currentAudioFilePath;
    this.wakeWordRequested = false;
    this.onWakeDetected = null;
    this.wakeWordListening = false;
    this.wakeWordPromoting = false;
    this.acceptingAudio = false;
    this.isRecording = false;
    await this.wakeWordPcmQueue.catch(() => undefined);
    await this.stopWakeWordRuntime();
    await this.stopAndroidRecordingService().catch(error => {
      console.warn('[AudioEngine] Failed to stop the Android recording service after declined wake capture:', error);
    });
    await this.releaseRecordingResources();
    await this.releaseAudioInputRouting();
    if (audioFilePath && isAppOwnedRetainedAudioPath(audioFilePath)) {
      await this.cleanupAudioFile(audioFilePath);
      await RNFS.unlink(`${audioFilePath}.capture.json`).catch(() => undefined);
    }
    await this.releaseWhisperContext();
    this.currentAudioFilePath = null;
    this.currentCaptureWasWakeTriggered = false;
    this.wakeWordBuffer.reset();
    this.wakeWordHandoffBuffer.reset();
  }

  private handleWakeWordStreamError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.latestError ??= message;
    if (this.wakeWordPromoting) return;
    if (this.isRecording) {
      if (this.acceptingAudio) {
        if (this.wakeWordCaptureError) this.wakeWordCaptureError(message);
        else void this.stopRecording();
      }
      return;
    }
    void this.failWakeWordListening(error);
  }

  private async failWakeWordListening(error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[AudioEngine] Wake-word detector stopped:', message);
    this.wakeWordRequested = false;
    this.wakeWordListening = false;
    this.onWakeDetected = null;
    this.wakeWordEventSubscription?.remove();
    this.wakeWordEventSubscription = null;
    await this.stopWakeWordRuntime();
    if (!this.isRecording) await this.releaseRecordingResources();
    this.wakeWordBuffer.reset();
    this.wakeWordHandoffBuffer.reset();
  }

  private async stopWakeWordRuntime(): Promise<void> {
    this.wakeWordEventSubscription?.remove();
    this.wakeWordEventSubscription = null;
    if (!this.wakeWordRuntimeStarted) return;
    this.wakeWordRuntimeStarted = false;
    try {
      await NativeModules.WakeWordSpotter?.stop?.();
    } catch (error) {
      console.warn('[AudioEngine] Failed to stop the native wake-word spotter:', error);
    }
  }

  private async promoteWakeWordCapture(
    onCaptureError?: (error: string) => void,
    wakeWordTriggered = true,
  ): Promise<void> {
    if (!this.currentAudioStream || !this.wakeWordPromoting) {
      throw new Error('Wake-word microphone stream is unavailable');
    }

    this.isRecording = true;
    this.latestError = null;
    this.currentCaptureWasWakeTriggered = wakeWordTriggered;
    this.pendingAudioWrites = Promise.resolve();
    this.wakeWordCaptureError = onCaptureError ?? null;

    try {
      await requestRecordingNotificationPermission();
      this.currentAudioFilePath = await this.buildRetainedAudioPath();
      await describeRecording(this.currentAudioFilePath);

      if (Platform.OS === 'android') {
        const startRecordingService = NativeModules.EventEmitter?.startActiveRecordingService;
        if (typeof startRecordingService !== 'function') {
          throw new Error('Android recording service is unavailable');
        }
        await startRecordingService.call(NativeModules.EventEmitter);
        this.androidRecordingServiceStarted = true;

        try {
          const route = await NativeModules.EventEmitter?.startAudioInputRouting?.();
          this.captureInputLabel = route === 'bluetooth'
            ? 'Bluetooth headset microphone'
            : route === 'wired'
              ? 'wired headset microphone'
              : route === 'phone'
                ? 'phone microphone'
                : null;
        } catch (error) {
          console.warn('[AudioEngine] Headset microphone routing failed; using the phone microphone:', error);
          this.captureInputLabel = 'phone microphone';
        }
      }

      const wavWriter = new WavFileWriter(RNFS as any, this.currentAudioFilePath, RECORDING_PCM_FORMAT);
      this.currentWavWriter = wavWriter;
      await wavWriter.initialize();

      while (this.wakeWordHandoffBuffer.sizeInBytes > 0) {
        const handoff = this.wakeWordHandoffBuffer.snapshotFrom(0);
        this.wakeWordHandoffBuffer.reset();
        for (const chunk of handoff) await wavWriter.appendAudioData(chunk);
      }
      if (this.latestError) throw new Error(this.latestError);

      this.wakeWordPromoting = false;
      this.acceptingAudio = true;
      this.wakeWordBuffer.reset();
      this.wakeWordHandoffBuffer.reset();
      console.log('[AudioEngine] Wake-word PCM stream promoted to voice recording.');
    } catch (error) {
      this.isRecording = false;
      this.acceptingAudio = false;
      this.wakeWordPromoting = false;
      await this.stopAndroidRecordingService().catch(serviceError => {
        console.warn('[AudioEngine] Failed to stop the Android recording service after wake capture failure:', serviceError);
      });
      await this.releaseRecordingResources();
      await this.releaseAudioInputRouting();
      this.currentAudioFilePath = null;
      this.wakeWordBuffer.reset();
      this.wakeWordHandoffBuffer.reset();
      this.currentCaptureWasWakeTriggered = false;
      throw error;
    }
  }

  async startRecording(onCaptureError?: (error: string) => void): Promise<void> {
    if (this.recoveryPromise) await this.recoveryPromise;
    if (this.isRecording) {
      if (this.wakeWordRequested && this.currentAudioStream && this.currentWavWriter) {
        this.wakeWordCaptureError = onCaptureError ?? null;
      }
      return;
    }

    const whisperReady = await this.ensureWhisperContext();
    if (!whisperReady) {
      throw new Error('Whisper model is unavailable');
    }

    if (this.wakeWordPromoting && this.currentAudioStream) {
      await this.promoteWakeWordCapture(onCaptureError, true);
      return;
    }

    if (this.wakeWordListening && this.currentAudioStream) {
      this.wakeWordListening = false;
      this.wakeWordPromoting = true;
      this.wakeWordBuffer.reset();
      this.wakeWordHandoffBuffer.reset();
      await this.stopWakeWordRuntime();
      await this.promoteWakeWordCapture(onCaptureError, false);
      return;
    }

    this.isRecording = true;
    this.latestError = null;
    this.pendingAudioWrites = Promise.resolve();
    let captureStarted = false;
    const captureError = (error: unknown) => {
      this.latestError ??= error instanceof Error ? error.message : String(error);
      if (captureStarted && this.acceptingAudio) {
        this.acceptingAudio = false;
        if (onCaptureError) onCaptureError(this.latestError);
        else void this.stopRecording();
      }
    };

    try {
      this.currentAudioFilePath = await this.buildRetainedAudioPath();
      await describeRecording(this.currentAudioFilePath);
      if (Platform.OS === 'android') {
        const startRecordingService = NativeModules.EventEmitter?.startActiveRecordingService;
        if (typeof startRecordingService !== 'function') {
          throw new Error('Android recording service is unavailable');
        }
        await startRecordingService.call(NativeModules.EventEmitter);
        this.androidRecordingServiceStarted = true;

        try {
          const route = await NativeModules.EventEmitter?.startAudioInputRouting?.();
          this.captureInputLabel = route === 'bluetooth'
            ? 'Bluetooth headset microphone'
            : route === 'wired'
              ? 'wired headset microphone'
              : route === 'phone'
                ? 'phone microphone'
                : null;
        } catch (error) {
          console.warn('[AudioEngine] Headset microphone routing failed; using the phone microphone:', error);
          this.captureInputLabel = 'phone microphone';
        }
      }

      const audioStream = new AudioPcmStreamAdapter();
      const wavWriter = new WavFileWriter(RNFS as any, this.currentAudioFilePath, RECORDING_PCM_FORMAT);
      this.currentAudioStream = audioStream;
      this.currentWavWriter = wavWriter;

      this.acceptingAudio = true;
      audioStream.onData((streamData: { data: Uint8Array }) => {
        if (!this.acceptingAudio) return;
        this.pendingAudioWrites = this.pendingAudioWrites
          .then(() => wavWriter.appendAudioData(streamData.data))
          .catch((error: unknown) => {
            captureError(error);
          });
      });
      audioStream.onError(captureError);

      await wavWriter.initialize();
      await audioStream.initialize({
        sampleRate: 16000,
        channels: 1,
        bitsPerSample: 16,
        audioSource: 6,
        bufferSize: 16 * 1024,
      });
      await audioStream.start();
      if (this.latestError) throw new Error(this.latestError);
      captureStarted = true;

      console.log('Recording started...');
    } catch (err) {
      this.isRecording = false;
      const errorObj = err as any;
      console.error('[AudioEngine] startRecording CRASHED details:', {
        message: errorObj?.message,
        stack: errorObj?.stack,
        keys: errorObj ? Object.keys(errorObj) : [],
        raw: String(err)
      });
      await this.stopAndroidRecordingService().catch(serviceError => {
        console.warn('[AudioEngine] Failed to stop the Android recording service after start failure:', serviceError);
      });
      this.acceptingAudio = false;
      await this.releaseRecordingResources();
      await this.releaseAudioInputRouting();
      // A failed start can still deliver PCM; leave descriptor and bytes for recovery.
      this.currentAudioFilePath = null;
      throw err;
    }
  }

  async stopRecording(onAudioRetained?: RetainedRecordingCallback): Promise<TranscriptionResult> {
    if (!this.isRecording || !this.currentAudioStream || !this.currentWavWriter) {
      await this.stopAndroidRecordingService().catch(error => {
        console.warn('[AudioEngine] Failed to stop the Android recording service:', error);
      });
      return { text: '' };
    }

    console.log('[AudioEngine] Stopping recording...');
    const audioStream = this.currentAudioStream;
    const wavWriter = this.currentWavWriter;
    const audioFilePath = this.currentAudioFilePath;
    let retainedAudioPath: string | null = null;
    let retentionCallbackInvoked = false;
    const retainAndNotify = async () => {
      retainedAudioPath ??= await this.retainAudioFile(audioFilePath);
      if (retainedAudioPath && onAudioRetained && !retentionCallbackInvoked) {
        retentionCallbackInvoked = true;
        if (!isAppOwnedCaptureAudioPath(retainedAudioPath)) {
          throw new Error('Recording storage failed; audio remains at ' + retainedAudioPath);
        }
        await repairRecordingHeader(retainedAudioPath);
        await onAudioRetained(retainedAudioPath, recordingNoteId(retainedAudioPath));
        await acknowledgeRecording(retainedAudioPath);
      }
      return retainedAudioPath;
    };

    let stopTimeout: ReturnType<typeof setTimeout> | null = null;
    let stopExpired = false;
    try {
      console.log('[AudioEngine] Calling audio stream stop()...');
      const stopPromise = Promise.resolve()
        .then(() => audioStream.stop())
        .then(async () => {
          this.acceptingAudio = false;
          await this.pendingAudioWrites;
          if (stopExpired) return;
          await wavWriter.finalize();
          if (audioFilePath && isAppOwnedCaptureAudioPath(audioFilePath)) {
            await repairRecordingHeader(audioFilePath);
          }
          await this.stopAndroidRecordingService();
        })
        .then(() => ({ stopped: true as const }))
        .catch(error => ({ stopped: false as const, error }));

      const stopOutcome = await Promise.race([
        stopPromise,
        new Promise<{ timedOut: true }>(resolve => {
          stopTimeout = setTimeout(() => {
            console.log('[AudioEngine] audio stream stop() timed out (timeout limit exceeded)');
            stopExpired = true;
            resolve({ timedOut: true });
          }, this.STOP_TIMEOUT_MS);
        }),
      ]);

      if (stopTimeout) {
        clearTimeout(stopTimeout);
        stopTimeout = null;
      }

      if ('timedOut' in stopOutcome) {
        throw new Error('Transcription stop timed out');
      }

      if (!stopOutcome.stopped) {
        throw stopOutcome.error instanceof Error ? stopOutcome.error : new Error(String(stopOutcome.error));
      }

      console.log('[AudioEngine] audio stream stop() resolved successfully');

      retainedAudioPath = await retainAndNotify();
      const transcription = retainedAudioPath
        ? await this.transcribeFile(retainedAudioPath)
        : audioFilePath
          ? await this.transcribeFile(audioFilePath)
          : { text: '' };
      const text = transcription.text.trim();
      const transcriptionError = transcription.error?.trim() || this.latestError || (!text ? 'No speech detected' : null);

      const result: TranscriptionResult = {
        text,
        ...(transcription.confidence !== undefined ? { confidence: transcription.confidence } : {}),
        ...(transcriptionError ? { error: transcriptionError } : {}),
        ...(retainedAudioPath ? { audioFilePath: retainedAudioPath } : {}),
      };

      return result;
    } catch (err) {
      console.error('Transcription error:', err);
      let message = err instanceof Error ? err.message : String(err);
      this.acceptingAudio = false;
      await this.pendingAudioWrites;
      if (audioFilePath && isAppOwnedCaptureAudioPath(audioFilePath)) {
        try {
          await repairRecordingHeader(audioFilePath);
        } catch (repairError) {
          message += `; WAV repair failed: ${repairError instanceof Error ? repairError.message : String(repairError)}`;
        }
      }
      await this.stopAndroidRecordingService().catch(serviceError => {
        console.warn('[AudioEngine] Failed to stop the Android recording service after stop failure:', serviceError);
      });
      await this.releaseRecordingResources();
      try {
        await retainAndNotify();
      } catch (retentionError) {
        console.error('[AudioEngine] Failed to notify durable audio retention:', retentionError);
      }

      return {
        text: '',
        error: message,
        ...(retainedAudioPath ? { audioFilePath: retainedAudioPath } : {}),
      };
    } finally {
      const shouldResumeWakeWord = this.wakeWordRequested ? this.onWakeDetected : null;
      this.isRecording = false;
      this.acceptingAudio = false;
      this.wakeWordPromoting = false;
      this.wakeWordCaptureError = null;
      if (stopTimeout) {
        clearTimeout(stopTimeout);
      }
      await this.stopAndroidRecordingService().catch(error => {
        console.warn('[AudioEngine] Failed to stop the Android recording service during cleanup:', error);
      });
      await this.releaseRecordingResources();
      await this.releaseAudioInputRouting();
      await this.releaseWhisperContext();
      this.currentAudioFilePath = null;
      this.currentCaptureWasWakeTriggered = false;
      if (shouldResumeWakeWord) {
        void this.startWakeWordDetection(shouldResumeWakeWord).catch(error => {
          console.error('[AudioEngine] Could not resume foreground wake-word detection:', error);
        });
      }
    }
  }

  getCaptureInputLabel(): string | null {
    return this.captureInputLabel;
  }

  private async releaseAudioInputRouting(): Promise<void> {
    if (Platform.OS !== 'android') return;
    try {
      await NativeModules.EventEmitter?.stopAudioInputRouting?.();
    } catch (error) {
      console.warn('[AudioEngine] Failed to restore the previous audio route:', error);
    }
  }

  private async stopAndroidRecordingService(): Promise<void> {
    if (Platform.OS !== 'android' || !this.androidRecordingServiceStarted) return;
    const stopRecordingService = NativeModules.EventEmitter?.stopActiveRecordingService;
    if (typeof stopRecordingService !== 'function') {
      throw new Error('Android recording service stop is unavailable');
    }
    await stopRecordingService.call(NativeModules.EventEmitter);
    this.androidRecordingServiceStarted = false;
  }

  async transcribeFile(filePathOrAsset: string | number): Promise<TranscriptionResult> {
    const whisperReady = await this.ensureWhisperContext();
    if (!whisperReady || !this.whisperContext) {
      return { text: '' };
    }

    const normalizedInput =
      typeof filePathOrAsset === 'string' ? filePathOrAsset.replace(/^file:\/\//i, '') : filePathOrAsset;

    let result: any;
    try {
      result = await this.transcribeWithWhisperContext(normalizedInput);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/context not found/i.test(message)) {
        throw error;
      }

      console.warn('[AudioEngine] Whisper context was lost; reinitializing once before retrying transcription.');
      this.whisperContext = null;
      const readiness = await this.initializeModels();
      if (!readiness.transcriptionReady || !this.whisperContext) {
        throw error;
      }
      result = await this.transcribeWithWhisperContext(normalizedInput);
    }
    let text = this.normalizeTranscript((result.result || '').replace(NON_SPEECH_SEGMENT_REGEX, '').trim());
    if (this.currentCaptureWasWakeTriggered) {
      text = this.removeLeadingWakeWord(text);
    }

    if (result.isAborted) {
      return {
        text: '',
        error: 'Transcription aborted',
      };
    }

    console.log('[AudioEngine] File transcription details:', {
      textLength: text.length,
      segmentCount: Array.isArray(result.segments) ? result.segments.length : 0,
      language: result.language ?? 'unknown',
      isAborted: Boolean(result.isAborted),
    });

    return {
      text,
    };
  }

  private async transcribeWithWhisperContext(filePath: string | number): Promise<any> {
    const { promise } = this.whisperContext.transcribe(filePath, {
      ...this.TRANSCRIBE_OPTIONS,
    });
    return promise;
  }

  async deleteRetainedAudioFile(filePath: string): Promise<boolean> {
    if (!isAppOwnedCaptureAudioPath(filePath)) {
      throw new Error('Refusing to delete audio outside app-owned capture storage');
    }

    const normalizedPath = normalizeLocalAudioPath(filePath);
    if (!(await RNFS.exists(normalizedPath))) {
      return false;
    }

    await RNFS.unlink(normalizedPath);
    return true;
  }

  async recoverInterruptedRecordings(onRetained: RetainedRecordingCallback): Promise<number> {
    if (this.isRecording || this.currentAudioStream) return 0;
    if (this.recoveryPromise) return this.recoveryPromise;
    this.recoveryPromise = recoverRecordings(onRetained);
    try {
      return await this.recoveryPromise;
    } finally {
      this.recoveryPromise = null;
    }
  }

  private async retainAudioFile(sourcePath: string | null): Promise<string | null> {
    if (!sourcePath) {
      return null;
    }

    if (isAppOwnedRetainedAudioPath(sourcePath)) return sourcePath;

    try {
      if (!(await RNFS.exists(RETAINED_AUDIO_DIRECTORY))) {
        await RNFS.mkdir(RETAINED_AUDIO_DIRECTORY);
      }

      const destinationPath = await this.buildRetainedAudioPath();
      await describeRecording(destinationPath);

      try {
        await RNFS.moveFile(sourcePath, destinationPath);
        return destinationPath;
      } catch (moveError) {
        // Some native filesystems can finish a move but still reject. Only trust that
        // destination when the source no longer exists; otherwise allocate a fresh copy
        // target if something raced into the original candidate.
        const sourceStillExists = await RNFS.exists(sourcePath);
        const destinationExists = await RNFS.exists(destinationPath);
        if (!sourceStillExists && destinationExists) {
          console.warn('[AudioEngine] Audio move reported an error after retaining the file:', moveError);
          return destinationPath;
        }

        try {
          const copyDestinationPath = destinationExists
            ? await this.buildRetainedAudioPath()
            : destinationPath;
          if (copyDestinationPath !== destinationPath) await describeRecording(copyDestinationPath);
          await RNFS.copyFile(sourcePath, copyDestinationPath);
          if (Number((await RNFS.stat(sourcePath)).size) !== Number((await RNFS.stat(copyDestinationPath)).size)) {
            throw new Error('Durable audio copy was incomplete; temporary original preserved');
          }
          await repairRecordingHeader(copyDestinationPath);
          await this.cleanupAudioFile(sourcePath);
          return copyDestinationPath;
        } catch (copyError) {
          console.warn('[AudioEngine] Failed to move or copy retained audio; keeping temporary source:', {
            moveError,
            copyError,
          });
          return sourcePath;
        }
      }
    } catch (error) {
      console.warn('[AudioEngine] Failed to prepare durable retained-audio storage; keeping temporary source:', error);
      return sourcePath;
    }
  }

  private async buildRetainedAudioPath(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const timestamp = Date.now().toString(36);
      const random = Math.random().toString(36).slice(2, 10);
      const attemptSuffix = attempt === 0 ? '' : `-${attempt.toString(36)}`;
      const candidate = `${RETAINED_AUDIO_DIRECTORY}/contextengine-retained-${timestamp}-${random}${attemptSuffix}.wav`;
      if (!(await RNFS.exists(candidate))) {
        return candidate;
      }
    }

    throw new Error('Unable to allocate a unique retained-audio filename');
  }

  private async releaseRecordingResources(): Promise<void> {
    const audioStream = this.currentAudioStream;
    this.currentAudioStream = null;
    this.currentWavWriter = null;

    if (!audioStream) {
      return;
    }

    try {
      let releaseTimeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          audioStream.release(),
          new Promise<void>(resolve => { releaseTimeout = setTimeout(resolve, 1500); }),
        ]);
      } finally {
        if (releaseTimeout) clearTimeout(releaseTimeout);
      }
    } catch (error) {
      console.warn('[AudioEngine] Failed to release audio stream:', error);
    }

    await this.pendingAudioWrites;
  }

  private async releaseWhisperContext(): Promise<void> {
    if (!this.whisperContext) {
      return;
    }

    try {
      if (typeof this.whisperContext.release === 'function') {
        await this.whisperContext.release();
      }
    } catch (error) {
      console.warn('[AudioEngine] Failed to release whisper context:', error);
    } finally {
      this.whisperContext = null;
    }
  }

  private async cleanupAudioFile(filePath: string | null): Promise<void> {
    if (!filePath) {
      return;
    }

    try {
      if (await RNFS.exists(filePath)) {
        await RNFS.unlink(filePath);
      }
    } catch (error) {
      console.warn('[AudioEngine] Failed to clean up audio file:', error);
    }
  }

  private normalizeTranscript(text: string): string {
    if (!text) {
      return '';
    }

    const sentences = text
      .split(SENTENCE_SPLIT_REGEX)
      .map(sentence => sentence.trim())
      .filter(Boolean);

    if (sentences.length === 0) {
      return text.trim();
    }

    const deduped: string[] = [];
    for (const sentence of sentences) {
      if (deduped[deduped.length - 1]?.toLowerCase() === sentence.toLowerCase()) {
        continue;
      }
      deduped.push(sentence);
    }

    return deduped.join(' ').trim();
  }

  private removeLeadingWakeWord(text: string): string {
    return text.replace(/^\s*remember\b[\s,.:;!?—-]*/i, '').trim();
  }
}
