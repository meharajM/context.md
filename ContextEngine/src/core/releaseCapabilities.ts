import { Platform } from 'react-native';

// Assistant text intake is implemented, but stays hidden until both platforms pass device invocation checks.
export const RELEASE_CAPABILITIES = {
  voiceCapture: Platform.OS === 'android' || Platform.OS === 'ios',
  voiceImport: false,
  assistantCapture: false,
  headsetTrigger: false,
  wakeWord: false,
};
