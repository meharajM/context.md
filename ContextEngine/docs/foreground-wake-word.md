# Foreground offline wake-word prototype

The native detector is an offline Sherpa-ONNX keyword spotter for the English phrase **“Remember.”** It is implemented for iOS and Android but remains behind the existing release capability gate. The app must not enable the setting or claim this capture mode until both platform builds and physical-device detection, audio handoff, permission, interruption, and battery checks pass.

## Runtime and model provenance

- Runtime: `com.github.k2-fsa:sherpa-onnx:v2.0.3` on Android and the `sherpa-onnx` Swift Package product pinned to exact version `2.0.3` on iOS. Runtime source and license: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), Apache-2.0.
- Model: `sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01-mobile`, an English mobile Zipformer keyword-spotting model. [Model card](https://www.modelscope.cn/pkufool/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01) lists Apache License 2.0. This records the model card's declared license; it does not independently establish licensing for every training example.
- Source archive: [official sherpa-onnx release asset](https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01-mobile.tar.bz2), 15,667,804 bytes, SHA-256 `2e6ac2577310bfa2f4b6b5fab0478b868c9d0b2cb2c51b3e13b50581b588864d`.
- The app packages only the int8 encoder (4,000,908 bytes), fp32 decoder (1,063,189 bytes), int8 joiner (163,380 bytes), tokens (5,006 bytes), and the 15-byte keyword file. Model files and tokens total 5,232,483 bytes; the `prepare-wake-word-model.sh` build step verifies the archive and each model-file SHA-256 before copying.
- The generated model archive/assets are not committed. Android generates them under `android/app/build/generated/assets`; iOS generates them in the Xcode product resources. Build machines therefore need `curl`, `tar`, and `shasum` or `sha256sum`, and network access to the pinned GitHub release asset.

The selected model takes a pre-tokenized phrase in `scripts/wake-word/keywords.txt` (`▁RE ME M BER`). It runs CPU-only at 16 kHz, mono, signed 16-bit PCM. The feature is foreground-only; no background service is started for listening. The current code does not establish a minimum supported device, acceptable battery drain, false-accept rate, or missed-detection rate. Those require physical-device measurements before the release gate can change.

## Audio privacy and handoff

The microphone PCM received while armed is kept in a bounded in-memory ring buffer and sent to the native decoder; it is not written to a WAV. Native detection returns the last recognized token timestamp in seconds. The JS layer converts it to the sample timeline and begins the retained recording after that boundary plus a 150 ms guard. Only those post-boundary samples enter the saved WAV. If a timestamp is absent or invalid, buffered PCM is discarded and capture starts with the next microphone chunk; this protects privacy but can clip the first dictated words, so that condition must be measured in physical-device testing. The recognizer timestamps, guard interval, and first-dictated-word coverage require confirmation with real iOS and Android audio; do not interpret unit tests as acoustic validation.

The native spotter and PCM listener stop when the app disarms, backgrounds, errors, or the store declines a wake event. Declined handoffs release the microphone, remove a partial WAV and its recovery descriptor, clear the in-memory buffers, and do not transcribe or retain the rejected capture. A successful handoff must call the standard store capture action, so the ordinary Inbox-first durability and WAV retention rules continue to apply. For wake-originated captures, the leading “Remember” is removed from the local Whisper transcript before store persistence.

## Readiness and release gate

`initializeModels()` performs an asset-presence query and does not instantiate the KWS engine. `startWakeWordDetection()` prepares the model only after the listener is armed. `RELEASE_CAPABILITIES.wakeWord` remains false; the settings switch is not a supported release path until a separate integration changes that gate with evidence.

Required validation before enabling:

1. Resolve and build the pinned iOS package with the production LiteRT local package present.
2. Build Android debug and release variants, verify model assets are bundled, and inspect the resulting size and 16 KB native-library compatibility.
3. Test false positives, missed detections, threshold tuning, and keyword pronunciation across accents/noise on physical iOS and Android devices.
4. Measure CPU, memory, heat, battery drain, interruptions, app foreground/background transitions, and all microphone ownership handoffs.
5. Verify sample timestamp semantics and post-trigger crop with recorded fixtures and physical speech, proving pre-trigger PCM is absent and first dictated words are retained.
6. Confirm store acceptance/decline handling, permission copy, app lifecycle disarm, and Whisper removal of the wake phrase.
