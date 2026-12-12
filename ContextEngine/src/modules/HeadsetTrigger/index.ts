import { NativeModules, Platform } from 'react-native';

type HeadsetTriggerNativeModule = {
  announceGuidance?: (text: string) => Promise<void> | void;
  setHeadsetTriggerEnabled?: (enabled: boolean) => Promise<boolean> | boolean;
  setLockScreenCaptureEnabled?: (enabled: boolean) => Promise<boolean> | boolean;
};

const isSupportedPlatform = Platform.OS === 'ios' || Platform.OS === 'android';

const getNativeModule = (): HeadsetTriggerNativeModule | undefined =>
  isSupportedPlatform ? (NativeModules.EventEmitter as HeadsetTriggerNativeModule | undefined) : undefined;

export async function setHeadsetTriggerEnabled(enabled: boolean): Promise<void> {
  const toggle = getNativeModule()?.setHeadsetTriggerEnabled;
  if (typeof toggle !== 'function') {
    if (enabled) throw new Error('Headset trigger is unavailable on this device');
    return;
  }
  if (enabled) {
    if (!(await toggle(true))) throw new Error('Headset trigger is unavailable on this device');
  } else {
    await toggle(false);
  }
}

export async function setLockScreenHeadsetCaptureEnabled(enabled: boolean): Promise<boolean> {
  const nativeModule = getNativeModule();
  const toggle = nativeModule?.setLockScreenCaptureEnabled;

  if (typeof toggle !== 'function') {
    if (enabled) throw new Error('Lock-screen headset capture is unavailable on this device');
    return false;
  }

  const available = await toggle(enabled);
  if (enabled && !available) throw new Error('Lock-screen headset capture is unavailable on this device');
  return available;
}
