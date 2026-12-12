jest.mock('../../../shared/utils/permissions', () => ({
  requestAudioPermissions: jest.fn(),
  requestRecordingNotificationPermission: jest.fn(async () => true),
}));

jest.mock('../../../../node_modules/whisper.rn/lib/module/realtime-transcription/adapters/AudioPcmStreamAdapter', () => ({
  AudioPcmStreamAdapter: jest.fn(),
}));

jest.mock('../../../../node_modules/whisper.rn/lib/module/utils/WavFileWriter', () => ({
  WavFileWriter: jest.fn(),
}));

jest.mock('../../../../node_modules/whisper.rn/lib/module/index', () => ({
  initWhisper: jest.fn(),
}));

jest.mock('../../../modules/ContextManager', () => ({
  ContextManager: {
    appendThought: jest.fn(async () => undefined),
    readContext: jest.fn(async () => []),
    getInboxThoughts: jest.fn(() => []),
    updateThought: jest.fn(async () => true),
  },
}));

import {
  requestAudioPermissions,
  requestRecordingNotificationPermission,
} from '../../../shared/utils/permissions';
import { Platform } from 'react-native';
import { useAppStore } from '../../../core/store';
import { ContextManager } from '../../../modules/ContextManager';
import { AudioEngineImpl } from '../AudioEngineImpl';

const EMPTY_AUDIO_READINESS = {
  transcriptionReady: false,
  wakeWordReady: false,
  missingModels: [],
  errors: [],
};

describe('audio capture store gating', () => {
  let startRecordingSpy: jest.SpyInstance;
  let stopRecordingSpy: jest.SpyInstance;
  let initializeModelsSpy: jest.SpyInstance;
  let addThoughtMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    initializeModelsSpy = jest.spyOn(AudioEngineImpl.prototype, 'initializeModels').mockResolvedValue({
      ...EMPTY_AUDIO_READINESS,
      transcriptionReady: false,
    });
    startRecordingSpy = jest.spyOn(AudioEngineImpl.prototype, 'startRecording').mockResolvedValue(undefined);
    stopRecordingSpy = jest.spyOn(AudioEngineImpl.prototype, 'stopRecording').mockResolvedValue({
      text: '',
      confidence: 0,
    });
    addThoughtMock = jest.fn(async () => undefined);

    useAppStore.setState({
      sections: [],
      isRecording: false,
      recordingState: 'idle',
      status: 'Idle',
      queueSize: 0,
      pendingCount: 0,
      isProcessing: false,
      currentThoughtId: null,
      lastQueueError: null,
      isInitialized: false,
      appIsActive: true,
      audioReadiness: EMPTY_AUDIO_READINESS,
      manualCaptureEnabled: true,
      pushToRecordEnabled: true,
      wakeWordEnabled: false,
      liteRtEnabled: true,
      addThought: addThoughtMock,
    });

    (requestAudioPermissions as jest.Mock).mockResolvedValue(true);
  });

  afterEach(() => {
    initializeModelsSpy.mockRestore();
    startRecordingSpy.mockRestore();
    stopRecordingSpy.mockRestore();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('blocks record capture when transcription is unavailable', async () => {
    await useAppStore.getState().startCapture();

    expect(useAppStore.getState().recordingState).toBe('idle');
    expect(useAppStore.getState().isRecording).toBe(false);
    expect(useAppStore.getState().status).toBe('Recording unavailable');
    expect(startRecordingSpy).not.toHaveBeenCalled();
  });

  it('retries bundled voice model initialization on iOS', async () => {
    const originalOS = Object.getOwnPropertyDescriptor(Platform, 'OS');
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const retry = jest.spyOn(AudioEngineImpl.prototype, 'downloadWhisperModel').mockResolvedValue({
      ...EMPTY_AUDIO_READINESS,
      transcriptionReady: true,
    });

    try {
      await useAppStore.getState().downloadWhisperModel();
      expect(retry).toHaveBeenCalledTimes(1);
      expect(useAppStore.getState().audioReadiness.transcriptionReady).toBe(true);
      expect(useAppStore.getState().whisperModelError).toBeNull();
    } finally {
      if (originalOS) Object.defineProperty(Platform, 'OS', originalOS);
      retry.mockRestore();
    }
  });

  it('rejects wake-word enablement when wake-word readiness is false', () => {
    useAppStore.getState().setCaptureSetting('wakeWordEnabled', true);

    expect(useAppStore.getState().wakeWordEnabled).toBe(false);
    expect(useAppStore.getState().status).toBe('Wake word unavailable');
  });

  it('requests microphone permission before starting capture', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    (requestAudioPermissions as jest.Mock).mockResolvedValue(false);

    await useAppStore.getState().startCapture();

    expect(requestAudioPermissions).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().recordingState).toBe('idle');
    expect(useAppStore.getState().isRecording).toBe(false);
    expect(useAppStore.getState().status).toBe('Microphone access needed');
  });

  it('moves through starting and recording states on successful capture start', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });

    await useAppStore.getState().startCapture();

    expect(startRecordingSpy).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().recordingState).toBe('recording');
    expect(useAppStore.getState().isRecording).toBe(true);
    expect(useAppStore.getState().status).toBe('Listening...');
  });

  it('starts wake-word capture through the normal store path with its own opt-in', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true, wakeWordReady: true },
      pushToRecordEnabled: false,
      wakeWordEnabled: true,
      appIsActive: true,
    });
    stopRecordingSpy.mockResolvedValueOnce({ text: 'wake word note saved', confidence: 1 });

    const started = await useAppStore.getState().startCapture({ trigger: 'wakeWord' });

    expect(started).toBe(true);
    expect(startRecordingSpy).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().recordingState).toBe('recording');
    expect(useAppStore.getState().isRecording).toBe(true);

    await useAppStore.getState().stopCapture();

    expect(ContextManager.appendThought).toHaveBeenCalledWith('Inbox', 'wake word note saved', expect.objectContaining({
      sourceKind: 'voice',
      sourceTranscript: 'wake word note saved',
    }));
  });

  it('declines wake-word capture when its explicit opt-in is off', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true, wakeWordReady: true },
      pushToRecordEnabled: false,
      wakeWordEnabled: false,
    });

    const started = await useAppStore.getState().startCapture({ trigger: 'wakeWord' });

    expect(started).toBe(false);
    expect(requestAudioPermissions).not.toHaveBeenCalled();
    expect(startRecordingSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('idle');
  });

  it('declines a pending wake capture if the opt-in is turned off during permission handling', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true, wakeWordReady: true },
      pushToRecordEnabled: false,
      wakeWordEnabled: true,
    });
    (requestAudioPermissions as jest.Mock).mockImplementationOnce(async () => {
      useAppStore.setState({ wakeWordEnabled: false });
      return true;
    });

    const started = await useAppStore.getState().startCapture({ trigger: 'wakeWord' });

    expect(started).toBe(false);
    expect(startRecordingSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('idle');
  });

  it('declines a pending wake capture if the opt-in is turned off during notification handling', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true, wakeWordReady: true },
      pushToRecordEnabled: false,
      wakeWordEnabled: true,
    });
    (requestRecordingNotificationPermission as jest.Mock).mockImplementationOnce(async () => {
      useAppStore.setState({ wakeWordEnabled: false });
      return true;
    });

    const started = await useAppStore.getState().startCapture({ trigger: 'wakeWord' });

    expect(started).toBe(false);
    expect(startRecordingSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('idle');
  });

  it('keeps push-to-record capture gated when only wake-word capture is opted in', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true, wakeWordReady: true },
      pushToRecordEnabled: false,
      wakeWordEnabled: true,
    });

    const started = await useAppStore.getState().startCapture();

    expect(started).toBe(false);
    expect(startRecordingSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().status).toBe('Recording unavailable');
  });

  it('captures start failures as an error state', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    startRecordingSpy.mockRejectedValueOnce(new Error('native start failed'));

    await useAppStore.getState().startCapture();

    expect(useAppStore.getState().recordingState).toBe('error');
    expect(useAppStore.getState().isRecording).toBe(false);
    expect(useAppStore.getState().status).toBe('Mic Error: native start failed');
  });

  it('returns false when wake-word capture cannot be promoted', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true, wakeWordReady: true },
      pushToRecordEnabled: false,
      wakeWordEnabled: true,
    });
    startRecordingSpy.mockRejectedValueOnce(new Error('native promotion failed'));

    const started = await useAppStore.getState().startCapture({ trigger: 'wakeWord' });

    expect(started).toBe(false);
    expect(useAppStore.getState().recordingState).toBe('error');
    expect(useAppStore.getState().isRecording).toBe(false);
  });

  it('returns false when wake-word audio readiness cannot be initialized', async () => {
    useAppStore.setState({
      audioReadiness: EMPTY_AUDIO_READINESS,
      pushToRecordEnabled: false,
      wakeWordEnabled: true,
    });
    initializeModelsSpy.mockRejectedValueOnce(new Error('native audio unavailable'));

    const started = await useAppStore.getState().startCapture({ trigger: 'wakeWord' });

    expect(started).toBe(false);
    expect(startRecordingSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('idle');
    expect(useAppStore.getState().status).toBe('Recording unavailable');
  });

  it('stops capture, persists the transcript, and returns to idle', async () => {
    const { ProcessingQueueManager } = require('../../../modules/SynthesisEngine/ProcessingQueueManager') as typeof import('../../../modules/SynthesisEngine/ProcessingQueueManager');
    const addToQueueSpy = jest.spyOn(ProcessingQueueManager, 'addToQueue').mockReturnValue('queued-1');
    jest.spyOn(ProcessingQueueManager, 'getState').mockReturnValue({
      pendingCount: 1,
      isProcessing: false,
      currentThoughtId: null,
      lastError: null,
      blockedReason: null,
      clarification: null,
    });
    jest.spyOn(ProcessingQueueManager, 'getQueueSnapshot').mockReturnValue([]);

    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    stopRecordingSpy.mockResolvedValueOnce({ text: 'hello world', confidence: 1 });

    await useAppStore.getState().startCapture();
    await useAppStore.getState().stopCapture();

    expect(stopRecordingSpy).toHaveBeenCalledTimes(1);
    expect(addThoughtMock).not.toHaveBeenCalled();
    expect(ContextManager.appendThought).toHaveBeenCalledWith('Inbox', 'hello world', expect.objectContaining({
      sourceKind: 'voice',
      sourceTranscript: 'hello world',
    }));
    expect(addToQueueSpy).toHaveBeenCalledWith(
      'hello world',
      'voice',
      expect.objectContaining({
        sectionHeader: 'Inbox',
        thoughtText: 'hello world',
        noteId: expect.any(String),
      }),
      expect.objectContaining({
        noteId: expect.any(String),
        selectedTopic: null,
      }),
    );
    expect(useAppStore.getState().recordingState).toBe('idle');
    expect(useAppStore.getState().isRecording).toBe(false);
    expect(useAppStore.getState().status).toBe('Voice note queued');

    addToQueueSpy.mockRestore();
  });

  it('persists retained audio failures instead of labeling them as no speech', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    stopRecordingSpy.mockResolvedValueOnce({
      text: '',
      confidence: 0,
      error: 'native transcription failed',
      audioFilePath: '/tmp/contextengine-voice.wav',
    });

    await useAppStore.getState().startCapture();
    await useAppStore.getState().stopCapture();

    expect(ContextManager.appendThought).toHaveBeenCalledWith('Inbox', 'Voice capture retained', expect.objectContaining({
      sourceKind: 'voice',
      sourceMetadata: expect.objectContaining({
        audioFilePath: '/tmp/contextengine-voice.wav',
      }),
    }));
    expect(useAppStore.getState().recordingState).toBe('error');
    expect(useAppStore.getState().status).toBe('Temporary audio saved in Inbox; durable storage failed');
  });

  it('saves an unrecognized recording in Inbox so the audio is not lost', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    stopRecordingSpy.mockResolvedValueOnce({
      text: '',
      confidence: 0,
      error: 'No speech detected',
      audioFilePath: '/tmp/contextengine-voice.wav',
    });

    await useAppStore.getState().startCapture();
    await useAppStore.getState().stopCapture();

    expect(ContextManager.appendThought).toHaveBeenCalledWith('Inbox', 'Voice capture retained', expect.objectContaining({
      sourceKind: 'voice',
      sourceMetadata: expect.objectContaining({
        audioFilePath: '/tmp/contextengine-voice.wav',
      }),
    }));
    expect(useAppStore.getState().recordingState).toBe('error');
    expect(useAppStore.getState().status).toBe('Temporary audio saved in Inbox; durable storage failed');
  });

  it('returns to idle without queuing empty speech', async () => {
    jest.useFakeTimers();
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    stopRecordingSpy.mockResolvedValueOnce({ text: '', confidence: 0 });

    await useAppStore.getState().startCapture();
    await useAppStore.getState().stopCapture();
    await jest.advanceTimersByTimeAsync(2000);

    expect(addThoughtMock).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('idle');
    expect(useAppStore.getState().isRecording).toBe(false);
    expect(useAppStore.getState().status).toBe('Idle');
  });

  it('surfaces stop failures as an error state', async () => {
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    stopRecordingSpy.mockRejectedValueOnce(new Error('native stop failed'));

    await useAppStore.getState().startCapture();
    await useAppStore.getState().stopCapture();

    expect(addThoughtMock).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('error');
    expect(useAppStore.getState().isRecording).toBe(false);
    expect(useAppStore.getState().status).toBe('Process Error: native stop failed');
  });

  it('keeps capture busy while timed-out transcription continues in the background', async () => {
    jest.useFakeTimers();
    useAppStore.setState({
      audioReadiness: { ...EMPTY_AUDIO_READINESS, transcriptionReady: true },
    });
    stopRecordingSpy.mockImplementationOnce(
      () => new Promise(() => undefined) as Promise<{ text: string; confidence: number }>,
    );

    await useAppStore.getState().startCapture();
    const stopPromise = useAppStore.getState().stopCapture();
    await jest.advanceTimersByTimeAsync(30000);
    await stopPromise;

    expect(addThoughtMock).not.toHaveBeenCalled();
    expect(useAppStore.getState().recordingState).toBe('transcribing');
    expect(useAppStore.getState().isRecording).toBe(true);
    expect(useAppStore.getState().status).toBe('Saving audio; transcription continues');
  });
});

// Future voice behavior requires explicit release capability opt-in.
jest.mock('../../../core/releaseCapabilities', () => ({
  RELEASE_CAPABILITIES: {
    voiceCapture: true, voiceImport: true, assistantCapture: true, headsetTrigger: true, wakeWord: true,
  },
}));
