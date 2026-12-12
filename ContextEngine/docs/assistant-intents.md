# Assistant Text Capture

## Current status — 2026-12-12

The iOS App Intent and Android App Action/launcher shortcut save OS-delivered text to the platform's durable incoming-content outbox. The app drains that content through the shared incoming-content route, writes it to Inbox before acknowledging the outbox entry, then attempts local synthesis. A stable ID prevents duplicate notes when a drain is replayed, including concurrent attempts. Existing share entries keep their current review flow.

This implementation is release-gated on both platforms. `RELEASE_CAPABILITIES.assistantCapture` remains false and Settings hides assistant setup until Siri/Shortcuts and Android assistant invocation plus cold-start delivery are verified on supported physical devices. Code-level outbox, routing, and persistence tests do not establish OS discovery or invocation support.

The assistant path accepts text only. It does not open the microphone recorder, add a wake word, parse arbitrary assistant conversations, or change existing Android quick widget capture and text sharing. If local synthesis is unavailable or fails, the original text remains safely saved in Inbox.

## Platform wiring

- iOS `CaptureThoughtIntent` writes `SharedContentStore` entries with `sourceKind: assistant`; a native event asks the active app to drain pending content. The registered shortcut phrases interpolate the text parameter. Physical Siri/Shortcuts discoverability and cold-start behavior are unverified.
- Android `MainActivity` saves the incoming `assistant_content` parameter through `IncomingShareOutbox`, removes the consumed intent extra, and signals the incoming-content listener. The manifest includes the App Action capability and launcher shortcut. Physical Google Assistant discovery/invocation is unverified.
- `ImportScreen` saves assistant entries via `addThought(text, 'text', stableId)` and acknowledges only after the save resolves. Same-ID calls are serialized in the store.

No exact assistant phrases or OS-level availability claims are documented until verified on supported devices.


This describes a planned OS-level Siri/Shortcuts text capture path. Assistant capture is not enabled in the current release.

## Planned invocation patterns

- "Add this to my context in Context Engine"
- "Capture thought with Context Engine"
- Any equivalent Siri or Shortcuts action that passes a text payload into the app action

## Planned behavior

- The intent accepts text content only.
- Payload text is normalized before it enters the app store.
- Assistant captures use the same persistence-safe queue flow as manual text capture.
- Empty or whitespace-only payloads are ignored.

## Platform limits

- No custom wake word is required or implemented for this path.
- Assistant capture is not free-form parsing of arbitrary assistant output.
- The user still has to bind the action in Shortcuts or the platform settings flow where required.
- Android headset capture is a separate, enabled path; assistant intents remain gated.
