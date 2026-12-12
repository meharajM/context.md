import { Platform } from 'react-native';

export const PRODUCTION_RELEASE_CAPABILITIES = {
  voiceCapture: Platform.OS === 'android' || Platform.OS === 'ios',
  voiceImport: false,
  assistantCapture: false,
  headsetTrigger: false,
  wakeWord: false,
};

const DEBUG_QA_CAPABILITIES = {
  voiceImport: __DEV__,
  assistantCapture: __DEV__,
  headsetTrigger: __DEV__,
  wakeWord: __DEV__,
};

// Deferred integrations are available to debug builds for QA; production gates stay false.
export const RELEASE_CAPABILITIES = {
  ...PRODUCTION_RELEASE_CAPABILITIES,
  ...DEBUG_QA_CAPABILITIES,
};
