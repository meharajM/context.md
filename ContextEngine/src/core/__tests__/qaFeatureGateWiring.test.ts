import { readFileSync } from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve(__dirname, '../../..');
const read = (file: string) => readFileSync(path.join(projectRoot, file), 'utf8');

describe('debug QA voice wiring', () => {
  it('registers Android assistant actions and media-button receiver in debug manifest only', () => {
    const mainManifest = read('android/app/src/main/AndroidManifest.xml');
    const debugManifest = read('android/app/src/debug/AndroidManifest.xml');

    expect(mainManifest).not.toContain('android.app.shortcuts');
    expect(mainManifest).not.toContain('.HeadsetMediaButtonReceiver');
    expect(debugManifest).toContain('android.app.shortcuts');
    expect(debugManifest).toContain('@xml/shortcuts');
    expect(debugManifest).toContain('.HeadsetMediaButtonReceiver');
    expect(debugManifest).toContain('android:exported="false"');
    expect(debugManifest).toContain('android.intent.action.MEDIA_BUTTON');
  });

  it('publishes the iOS assistant shortcut and native headset gates only in Debug', () => {
    const intent = read('ios/ContextEngine/Intents/CaptureThoughtIntent.swift');
    const emitter = read('ios/EventEmitter.swift');

    expect(intent.startsWith('#if DEBUG')).toBe(true);
    expect(intent).toContain('static var isDiscoverable: Bool = true');
    expect(intent).not.toContain('CONTEXT_ENGINE_VOICE_FUTURE');
    expect(emitter).toMatch(/#if DEBUG[\s\S]*headsetTriggerReleased = true[\s\S]*#else[\s\S]*headsetTriggerReleased = false/);
    expect(emitter).toMatch(/lockScreenHeadsetCaptureReleased = true[\s\S]*#else[\s\S]*lockScreenHeadsetCaptureReleased = false/);
  });

  it('gates Android assistant invocation and headset capture on BuildConfig.DEBUG', () => {
    expect(read('android/app/src/main/java/com/meharaj/contextengine/MainActivity.kt'))
      .toContain('if (!BuildConfig.DEBUG) return');
    expect(read('android/app/src/main/java/com/meharaj/contextengine/EventEmitter.kt'))
      .toContain('if (!VOICE_INTEGRATIONS_RELEASED || !BuildConfig.DEBUG)');
  });
});
