import RNFS from 'react-native-fs';
import { NativeModules, Platform } from 'react-native';
import * as ModelManager from '../../modules/SynthesisEngine/modelManager';
const {
  RELEASE_CAPABILITIES: ACTUAL_CAPABILITIES,
  PRODUCTION_RELEASE_CAPABILITIES: ACTUAL_PRODUCTION_CAPABILITIES,
} = jest.requireActual('../releaseCapabilities') as typeof import('../releaseCapabilities');

const mockInitializeModels = jest.fn();
const mockStartRecording = jest.fn();
const mockStopRecording = jest.fn();
const mockTranscribeFile = jest.fn();
const mockWakeWord = jest.fn();
const mockPermission = jest.fn();
const mockHeadset = jest.fn();
const mockRecoverInterruptedRecordings = jest.fn();

jest.mock('../../modules/AudioEngine/AudioEngineImpl', () => ({
  AudioEngineImpl: jest.fn().mockImplementation(() => ({
    initializeModels: mockInitializeModels,
    recoverInterruptedRecordings: mockRecoverInterruptedRecordings,
    startRecording: mockStartRecording,
    stopRecording: mockStopRecording,
    transcribeFile: mockTranscribeFile,
    startWakeWordDetection: mockWakeWord,
    stopWakeWordDetection: mockWakeWord,
  })),
}));
jest.mock('../../shared/utils/permissions', () => ({
  requestAudioPermissions: mockPermission,
  requestLockScreenCapturePermissions: mockPermission,
}));
jest.mock('../../modules/HeadsetTrigger', () => ({
  setHeadsetTriggerEnabled: mockHeadset,
  setLockScreenHeadsetCaptureEnabled: mockHeadset,
}));
jest.mock('../../modules/SynthesisEngine/SynthesisService', () => ({
  SynthesisService: {
    configure: jest.fn(),
    initialize: jest.fn(async () => ({ available: true })),
    getLiteRtReadiness: jest.fn(() => ({ available: true })),
  },
}));
jest.mock('../../modules/ContextManager', () => ({
  ContextManager: { readContext: jest.fn(async () => []), getInboxThoughts: jest.fn(() => []) },
}));

const { useAppStore } = require('../store') as typeof import('../store');

describe('platform release runtime boundary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.setState(useAppStore.getInitialState(), true);
    mockInitializeModels.mockResolvedValue({ transcriptionReady: false, wakeWordReady: false, missingModels: [], errors: [] });
    mockRecoverInterruptedRecordings.mockResolvedValue(0);
    (RNFS.exists as jest.Mock).mockResolvedValue(false);
  });

  it('keeps production gates off and exposes deferred integrations only in debug QA builds', () => {
    expect(ACTUAL_PRODUCTION_CAPABILITIES.voiceCapture).toBe(Platform.OS === 'android' || Platform.OS === 'ios');
    expect(ACTUAL_PRODUCTION_CAPABILITIES.headsetTrigger).toBe(false);
    expect(ACTUAL_PRODUCTION_CAPABILITIES.voiceImport).toBe(false);
    expect(ACTUAL_PRODUCTION_CAPABILITIES.assistantCapture).toBe(false);
    expect(ACTUAL_PRODUCTION_CAPABILITIES.wakeWord).toBe(false);
    expect(ACTUAL_CAPABILITIES.voiceCapture).toBe(Platform.OS === 'android' || Platform.OS === 'ios');
    for (const capability of ['voiceImport', 'assistantCapture', 'headsetTrigger', 'wakeWord'] as const) {
      expect(ACTUAL_CAPABILITIES[capability]).toBe(__DEV__);
    }
    expect(useAppStore.getInitialState().pushToRecordEnabled).toBe(ACTUAL_CAPABILITIES.voiceCapture);
  });

  it('initializes available voice support when eager audio is requested', async () => {
    // The mocked ready runtime needs a matching installed-model fixture.
    const models = jest.spyOn(ModelManager, 'resolveModelViews').mockResolvedValue(
      ModelManager.getSynthesisModels().map(model => ({ ...model, installed: true, verified: true })),
    );
    (NativeModules.LiteRtModule.getDeviceReadiness as jest.Mock).mockResolvedValueOnce({
      checkAvailable: true,
      isSimulator: true,
      totalMemoryBytes: 6 * 1024 ** 3,
      availableMemoryBytes: 2 * 1024 ** 3,
      lowMemory: false,
      thermalState: 'nominal',
      osVersion: '16',
      apiLevel: 36,
    });
    await useAppStore.getState().initializeEngine({ eagerAudio: true, eagerSynthesis: true });
    expect(mockInitializeModels).toHaveBeenCalledTimes(ACTUAL_CAPABILITIES.voiceCapture ? 1 : 0);
    expect(mockPermission).not.toHaveBeenCalled();
    expect(useAppStore.getState().status).toBe(ACTUAL_CAPABILITIES.voiceCapture ? 'Audio Unavailable' : 'Ready for local capture');
    models.mockRestore();
  });

  it('keeps wake-word opt-in independent from the headset opt-in', async () => {
    useAppStore.setState({
      appIsActive: false,
      pushToRecordEnabled: true,
      audioReadiness: { transcriptionReady: true, wakeWordReady: true, missingModels: [], errors: [] },
    });
    const state = useAppStore.getState();
    await state.setCaptureSetting('wakeWordEnabled', true);
    expect(useAppStore.getState().wakeWordEnabled).toBe(__DEV__);
    expect(useAppStore.getState().headsetTriggerEnabled).toBe(false);
    await state.setCaptureSetting('headsetTriggerEnabled', true);
    expect(useAppStore.getState().headsetTriggerEnabled).toBe(__DEV__);
    expect(useAppStore.getState().wakeWordEnabled).toBe(__DEV__);
  });

  it('declines wake-triggered capture when its capability gate is disabled', async () => {
    const originalWakeWordCapability = ACTUAL_CAPABILITIES.wakeWord;
    ACTUAL_CAPABILITIES.wakeWord = false;
    useAppStore.setState({
      wakeWordEnabled: true,
      appIsActive: true,
      recordingState: 'idle',
      audioReadiness: { transcriptionReady: true, wakeWordReady: true, missingModels: [], errors: [] },
    });

    try {
      await expect(useAppStore.getState().startCapture({ trigger: 'wakeWord' })).resolves.toBe(false);
      expect(mockPermission).not.toHaveBeenCalled();
      expect(mockStartRecording).not.toHaveBeenCalled();
      expect(useAppStore.getState().recordingState).toBe('idle');
    } finally {
      ACTUAL_CAPABILITIES.wakeWord = originalWakeWordCapability;
    }
  });

  it('rejects voice import before transcription or queueing', async () => {
    const originalVoiceImportCapability = ACTUAL_CAPABILITIES.voiceImport;
    ACTUAL_CAPABILITIES.voiceImport = false;
    try {
      await expect(useAppStore.getState().analyzeImportDraft({ sourceKind: 'voice', voiceFile: '/tmp/note.wav' }))
        .rejects.toThrow('Voice import is planned for a future release');
      await expect(useAppStore.getState().queueImportedThought({
        sourceKind: 'voice', transcript: 'Existing voice transcript', refinedText: 'Existing voice transcript',
        suggestedTopic: 'Inbox', tags: [], source: 'raw-fallback', selectedTopic: null,
        mergeCandidate: false, requiresApproval: false, voiceFile: '/tmp/note.wav',
      }))
        .rejects.toThrow('Voice import is planned for a future release');
      expect(mockTranscribeFile).not.toHaveBeenCalled();
    } finally {
      ACTUAL_CAPABILITIES.voiceImport = originalVoiceImportCapability;
    }
  });
});
