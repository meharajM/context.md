# `src/shared/hooks` Architecture

Shared hooks for cross-cutting app behavior.

## Files

- `useAppLifecycleSync.ts`: bridges React Native `AppState` changes into the Zustand store, schedules active Android model downloads when the app backgrounds, and refreshes device resource and Whisper readiness when it returns to the foreground.
- `useBackgroundSynthesisTask.ts`: receives iOS BGProcessingTask launches and drains the durable synthesis queue through the shared task runner.
- `useHeadsetTripleTapCapture.ts`: listens for `VoiceCaptureRequested` from either platform, synchronizes the separately saved headset opt-in after preference hydration, ignores late events after opt-out and routes accepted events through the existing recording state machine.
- `useQuickCaptureRequest.ts`: handles Android widget launch and Stop events plus iOS App Group widget requests. Android Stop waits through the store's `starting` phase and calls `stopCapture()` so WAV finalization and Inbox retention remain in the existing capture flow; iOS Write/Record requests open the app and route to the shared capture UI.

## Current Behavior

The lifecycle hook lets the store stop wake-word detection when backgrounded and restart foreground wake-word only when settings and readiness allow it. It refreshes memory/thermal readiness on app launch and return to foreground, allowing a resource-blocked queue to resume after reopening the app. On Android background transitions, it schedules an active Whisper or writing-model download through WorkManager; Android and iOS rehydrate durable Inbox work before requesting background synthesis. iOS background model downloads use RNFS URLSession handling through AppDelegate. Both platforms may defer or stop synthesis, so status reports accepted work without an ETA. User-started recording has its own microphone foreground service and notification Stop path on Android; the service never starts recording itself. Headset routing remains release-gated pending physical accessory and locked-screen validation.

## Release Scope

Android receives app/widget requests plus the active-recording notification Stop action. Assistant text enters the durable incoming-share outbox; iOS assistant intents write to the App Group shared-content store and notify the shared-content listener. Both assistant paths acknowledge only after stable-ID Inbox persistence. iOS widget actions open the app. The headset hook handles a shared event contract after persisted opt-in; the platform release gate remains off pending physical accessory tests. Wake-word lifecycle actions remain disabled.
