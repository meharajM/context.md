# iOS Intents Architecture

This directory contains iOS App Intent code.

## Files

- `CaptureThoughtIntent.swift`: intent scaffold for assistant-triggered text capture through OS-supported shortcuts.

## Current Behavior

The iOS 16+ Capture Thought intent implementation saves non-empty text to `SharedContentStore` with source kind `assistant` before returning. It opens the app, which reads the durable shared-content outbox and sends the capture through Inbox persistence and synthesis. A notification refreshes the incoming-content listener when the app is already active. A stable outbox ID lets a repeated drain avoid creating a second note.

Settings setup guidance and the one-tap Shortcuts button stay hidden in production behind the JS release capability. Debug builds compile a discoverable `ContextEngineShortcuts` provider for QA; production builds omit the App Intent and provider.

## Text Release Scope

The intent accepts text only and does not start the microphone recorder. Siri/Shortcuts discovery, phrase matching, and cold-launch delivery require verification on supported physical devices before the intent is published.
