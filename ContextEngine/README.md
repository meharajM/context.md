# Thought Notes

Thought Notes is the app in the [Though-notes-on-device-AI repository](https://github.com/meharajM/Though-notes-on-device-AI). Its mobile source project is `ContextEngine`.

Text-first, local-first notes for iOS and Android. Capture a typed thought, organize it with optional on-device AI, and keep context in local per-topic Markdown files.

## Current publication scope

- Android downloads the 32 MB Whisper tiny.en Q5_1 transcription model automatically on first launch. It stays in private app storage, works offline after download, and can be retried from Settings if setup fails.

- Typed notes persist in Inbox before asynchronous processing.
- LiteRT-LM organizes notes into topics using existing context and can generate a short per-capture summary while preserving the full original.
- Ambiguous routing asks for a topic choice; missing or failing AI keeps the original text in Inbox.
- Pasted-text import supports explicit topic selection and approval before suggested topic merges. Android text shared from another app may be filed automatically on-device when the model is ready; otherwise it remains recoverable.
- Browse threads, edit notes, retry Inbox synthesis, and share context through the native share sheet.
- Search saved note text, source transcripts, and topic names on device.
- Export the library as a plain JSON backup or restore it additively; existing notes are kept and audio recordings are not included.
- On Android and iOS, an optional Settings switch finds tasks in new notes and schedules local notifications with on-device AI; it asks for no task details and stays off until enabled.
- Models run locally. Compatible Android devices may automatically download the writing model when readiness and storage allow; explicit download controls also remain available. No cloud AI runtime or account is required.

Android also supports optional voice capture from the in-app Record control or home-screen widget. Widget Record starts on the launcher, shows a live timer and Stop control, and does not open the main app. Widget Write opens a compact text capture sheet. A recording can continue while the app is closed under a microphone foreground service and can be stopped from the widget or service notification. On iOS, in-app Record uses the bundled Whisper tiny.en model; user-started capture can continue while the app backgrounds. An iOS 17+ home-screen widget opens the app to start Write or Record. Siri/App Action text intake is implemented through the durable incoming-content flow but remains release-gated until invocation and cold-start delivery are verified on supported devices. Audio-file import, wake words, headset triggers, and spoken summaries remain deferred.

## Setup

Node.js 22.11+ and platform development tools are required.

```sh
npm install
cd ios
bundle exec pod install
cd ..
npm start
```

Run `npm run ios:device` for a connected, unlocked iPhone with Developer Mode enabled, or `npm run android` for Android. `npm run ios` targets the iPhone 16 simulator for UI/fallback checks; native iOS LiteRT inference is disabled in Simulator and must be tested on hardware.

## Local AI

Recommended model: Gemma3-1B-IT, approximately 585 MB, CPU backend, 4 GB device-memory target. Compatible Android devices may download it automatically when readiness and storage allow; download controls are also available from Home or Settings. Model assets are not committed. Captures remain usable in Inbox without the model.

On first launch, Thought Notes checks device RAM, available memory, free storage, thermal state and OS version where available. The recommended model targets at least 4 GB total RAM and 1 GB available RAM. Its optional download requires enough free storage for the model plus 512 MiB setup headroom. Typed notes remain in Inbox if the model is missing, the device is below the model baseline, or resources are temporarily constrained. Waiting synthesis resumes when the app is active and resources recover; Android also requests constrained WorkManager retries for eligible idle periods, while iOS retries after launch or foregrounding.

Canonical storage: `Documents/topics/*.md`; legacy `Documents/context.md` migrates at startup. Optional backups are plain JSON files saved to a location the user chooses. No claim of encrypted app storage or automatic cross-device synchronization is made.

## Validation

```sh
npm run validate:regression
npm run lint
npm run test:e2e:build:android
npm run test:e2e:android -- e2e/starter.test.js
```

With the checksum-verified recommended model already downloaded on the host, set `CONTEXTENGINE_MODEL_PATH=/absolute/path/gemma3-1b-it-int4.litertlm` when running the shared Detox suite to enable the real-inference journey. It must file a persisted note outside Inbox; fallback does not count as a pass.

Physical iPhone QA: follow `../skills/real-device-qa/SKILL.md`; evidence belongs under `artifacts/real-device-qa/` or the current release QA directory.

## Publication

`npm run release:preflight` checks combined store prerequisites; use `npm run release:preflight:android` for the Play-specific gate without iOS signing checks. `npm run ios:release` prepares an archive; `npm run android:release` requires externally supplied Play signing credentials. Keep signing inputs in git-ignored `.env.release.local` / `.release-secrets` as described in `docs/release-credentials.md`.

The Nov 8, 2026 [release tracker](implementation/index.md) records signed Android 1.0.7 (code 8) in Google Play automated pre-review checks. Physical Android voice transcription and the Android 14+ model-download job still need end-to-end verification. See the [store submission package](docs/store-submission-package.md) for publication requirements.
