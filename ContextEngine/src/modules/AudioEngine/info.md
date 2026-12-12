# `src/modules/AudioEngine` Architecture

This module abstracts speech capture and wake-word readiness.

## Files

- `index.ts`: abstract interface and readiness/result types.
- `AudioEngineImpl.ts`: current implementation backed by `whisper.rn`.
- Android `EventEmitter`/`AudioInputRouter`: selects a connected wired or Bluetooth headset microphone before recording and restores the prior audio route afterward.
- `BackgroundService.ts`: feature-gated no-op path for MVP background behavior.
- `__tests__`: store/audio behavior tests.

## Current Behavior

- iOS expects `whisper-tiny.en.bin` in the app bundle.
- Android downloads the pinned Whisper tiny.en Q5_1 model on first launch into private `files/models/` storage. Downloads use 16 MiB ranges, resume at the last complete range, and verify exact size and SHA-256 before moving the model into place.
- Android continues a live Whisper download through WorkManager when the app backgrounds; returning to the foreground reinitializes Whisper readiness from the installed model.
- iOS loads the bundled Whisper tiny.en model; Android downloads its pinned model into private storage on first launch. Both platforms transcribe on device, and recording stays unavailable until Whisper initializes successfully.
- Foreground wake-word uses the pinned Sherpa-ONNX keyword-spotting runtime on both platforms and build-generated, checksum-verified model assets. Readiness checks only packaged-file presence; model load is lazy until listener arming. The release capability gate remains false pending native build and physical-device QA; see `docs/foreground-wake-word.md`.
- While armed, 16 kHz mono PCM is sent to the on-device spotter and held only in a bounded in-memory sample timeline. The native token timestamp plus a 150 ms guard defines the saved-audio start. Only post-boundary PCM is written to the standard WAV path; a declined handoff clears PCM and removes any partial WAV/descriptor.
- The detector callback must run the standard store durable capture path. Returning `false`, or returning without starting AudioEngine capture, cleanly disarms and releases microphone resources. Wake-triggered Whisper output strips a leading “Remember”.
- `startRecording()` uses `AudioPcmStreamAdapter` plus `WavFileWriter` to stream microphone PCM into a temporary WAV file on both platforms.
- Android waits for the dedicated `ActiveRecordingService` to enter foreground before opening the PCM stream. Its notification Stop action is queued through `MainActivity` and the native event bridge until JS can call the store's normal stop/finalize flow; the service ends after WAV finalization, and its bridge acknowledgement waits for `onDestroy` to remove the foreground notification before Whisper transcription. iOS uses the microphone usage disclosure and audio background mode so a user-started recording can continue when the app backgrounds; return to the app to stop it. Start, stop, and timeout failures also attempt cleanup.
- Android 13+ asks once for notification permission when the user starts recording so the ongoing Stop action is visible. A denied choice is remembered and can be changed in Android Settings; denial does not block the microphone, and in-app Stop remains visible on every route.
- On Android, recording prefers an attached wired or Bluetooth microphone; Bluetooth SCO is awaited on API 24–30 and the communication device is selected on API 31+. If no headset route is available or Bluetooth access is denied, status identifies the phone microphone fallback.
- Android PCM stop calls `AudioRecord.stop()` before joining the native reader thread so a blocking `AudioRecord.read()` can exit; the persistent post-install patch lives in `scripts/patch-rn-audio-pcm-stream.js`.
- `stopRecording()` serializes and drains pending PCM writes, finalizes the WAV file, then awaits the store's retention callback before starting Whisper.
- If Android has discarded Whisper's native context while its JS handle remains, file transcription reinitializes it and retries once; retained audio remains the recovery path if that retry fails.
- The store writes a recovery note to Inbox before transcription. If Whisper outlasts the UI timeout, the note stays visible while transcription continues; a later transcript updates that same note and queues it once. Failed transcription or Inbox persistence keeps the audio and writes a recoverable Inbox entry.
- Wake-word callbacks use the store's `startCapture({ trigger: 'wakeWord' })` contract. The wake-word capability and the separate `wakeWordEnabled` opt-in must both be on; this path does not require `pushToRecordEnabled`. The store returns `true` only after capture reaches its recording state and returns `false` when disabled, unavailable, or busy, allowing AudioEngine to discard an unaccepted pending stream. Accepted audio uses the same `stopCapture()` retention and Inbox recovery path as manual recording. The release capability remains off pending verification.
- Retained-audio filenames combine timestamp, random suffix, and collision checks. If a native move fails, the engine copies first and removes the temporary source only after that copy succeeds; if durable storage fails entirely, it keeps and returns the original temporary source rather than deleting the only recording.
- User-requested retained-audio deletion validates that the target is a generated `contextengine-retained-*.wav` directly under `Documents/retained-audio`; imported, nested, path-traversal, and unrelated paths are rejected before filesystem access.
- iOS Whisper init is now forced to CPU mode with `useGpu: false` and `useCoreMLIos: false` to avoid the default higher-memory path in `whisper.rn`.
- File transcription uses reduced decode settings (`maxThreads: 1`, `nProcessors: 1`, `maxContext: 0`, `beamSize: 1`, `bestOf: 1`) to lower peak memory pressure.
- Whisper non-speech markers such as `[SOUND]`, `[MUSIC PLAYING]`, and `[BLANK_AUDIO]` normalize to an empty transcript, so they stay as retained Inbox audio instead of entering synthesis.
- Successful voice transcription is persisted by the store directly into `Inbox` before the durable source note is queued for synthesis. Whisper RN does not return confidence scores, so the engine leaves `confidence` unset.
- WAV finalization updates only the 44-byte header and propagates write failures, avoiding whole-recording base64 copies and silent partial files.
- Earlier emulator loopback runs produced both usable and incorrect transcripts. The 2026-10-20 signed-release rerun stopped and retained generated speech recordings, but Whisper returned `[Music]`/no usable transcript. A final 6 GiB AVD retry enabled both `-allow-host-audio` and runtime host-mic passthrough, yet generated speech still returned an empty transcript (“wind blowing”). This verifies stop and Inbox recovery, not repeatable speech recognition. Human speech and physical headset routing remain unverified.

## Agent Notes

- Do not present background or lock-screen wake-word as implemented.
- Do not mark wake-word ready by loading the model during app startup; `initializeModels()` only checks for generated model assets.
- Do not enable the wake-word release capability without iOS/Android native builds, physical false/missed-detection tests, timestamp and first-word crop validation, and resource measurements.
- Any audio error path must leave the store with `isRecording: false`.
- Lazy permission request belongs in the store action before recording starts.
- The store now distinguishes `starting`, `recording`, `stopping`, `transcribing`, and `error` capture phases.

- Production transcription diagnostics report counts/status only; full transcripts are never logged.
