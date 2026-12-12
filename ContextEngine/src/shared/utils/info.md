# `src/shared/utils` Architecture

Utility functions that are not feature-specific.

## Files

- `permissions.ts`: microphone and active-recording notification permission request helpers.
- `share.ts`: formats thread context and opens the native share sheet for general context sharing or AI-oriented prompts.
- `voiceFilePicker.ts`: native document picker wrapper for temporary voice imports and user-selected JSON backup import/export; voice copies are capped at 100 MB and backup files remain capped at 10 MB. Imported voice copies can only be deleted from their app-owned staging directory.
- `voiceImport.ts`: supported voice import extensions, path normalization, and source description helpers.
- `text.ts`: shared text normalization helpers for assistant capture payloads.
- `simpleStatus.ts`: short user-facing status copy, including explicit Inbox fallback and categorized outcomes.

## Policy

Audio permission is requested lazily when the user starts an audio action, not during initial app launch.
On Android 13+, active recording requests notification permission once so the foreground service's Stop action stays visible. A declined choice is remembered; users can still record and use the in-app Stop controls on every route.
