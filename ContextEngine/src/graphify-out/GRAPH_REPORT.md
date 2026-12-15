# Graph Report - src  (2026-12-15)

## Corpus Check
- 181 files · ~110,556 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 902 nodes · 2755 edges · 62 communities (33 shown, 29 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 50 edges (avg confidence: 0.85)
- Token cost: 23,001 input · 6,014 output

## Community Hubs (Navigation)
- Synthesis Pipeline
- Navigation and Preferences
- Context and Backups
- Automatic Reminders
- Import and Headset Capture
- Model Installation
- Thread and Search Views
- Retained Audio Recovery
- Capture UI and Readiness
- Synthesis Processing Queue
- App Chrome and Illustrations
- Audio Engine
- Settings Diagnostics
- Device Readiness and Models
- Queue UI and Design Tokens
- Assistant Shortcuts
- Audio Setup and Downloads
- Design System and Branding
- Store Tests
- Readiness and Capture Status
- Model Verification
- Quick Text Capture
- Voice Import Processing
- Background Synthesis Scheduling
- Background Synthesis Tests
- Release Scope Tests
- Permission Requests
- Bootstrap Tests
- Voice File Selection
- Capture State and Settings
- Wake Word Buffer
- Note Editor UI
- Android Module Loading
- Feature Architecture Docs
- App and Module Architecture
- QA Feature Gate Tests
- Background Synthesis Module
- Quick Capture Request Tests
- iOS Background Synthesis
- Text Normalization
- App Architecture
- Navigation Architecture
- App Icon
- BrandMark Component
- Component Architecture
- Core Architecture
- Capture Feature Architecture
- Readiness Feature Architecture
- Source Architecture
- Automatic Reminder Architecture
- Device Readiness Architecture
- Headset Trigger Architecture
- Module Architecture
- Synthesis Runtime Architecture
- Audio Architecture
- Shared Component Architecture
- Design System Architecture
- Hook Architecture
- Shared Architecture
- Notes Architecture
- UI Architecture

## God Nodes (most connected - your core abstractions)
1. `useAppStore` - 97 edges
2. `ContextManager` - 56 edges
3. `colors` - 37 edges
4. `AudioEngineImpl` - 36 edges
5. `Icon()` - 32 edges
6. `AppShell()` - 31 edges
7. `SynthesisService` - 30 edges
8. `typography` - 30 edges
9. `spacing` - 28 edges
10. `ProcessingQueueManager` - 27 edges

## Surprising Connections (you probably didn't know these)
- `toggle()` --indirect_call--> `SwitchRow()`  [INFERRED]
  features/settings/__tests__/AutomaticRemindersSection.test.tsx → shared/components/SwitchRow.tsx
- `SourceContextReference` --references--> `NoteSourceMetadata`  [EXTRACTED]
  modules/SynthesisEngine/ProcessingQueueManager.ts → shared/notes/noteTypes.ts
- `useAppBootstrap()` --calls--> `useAppStore`  [EXTRACTED]
  app/AppBootstrap.ts → core/store.ts
- `AppShell()` --calls--> `useAppStore`  [EXTRACTED]
  app/AppShell.tsx → core/store.ts
- `AppShell()` --calls--> `QueueScreen()`  [EXTRACTED]
  app/AppShell.tsx → features/queue/QueueScreen.tsx

## Import Cycles
- 2-file cycle: `modules/SynthesisEngine/SynthesisService.ts -> modules/SynthesisEngine/index.ts -> modules/SynthesisEngine/SynthesisService.ts`
- 3-file cycle: `modules/SynthesisEngine/SynthesisService.ts -> modules/SynthesisEngine/runtimes/LiteRtSynthesisRuntime.ts -> modules/SynthesisEngine/index.ts -> modules/SynthesisEngine/SynthesisService.ts`

## Hyperedges (group relationships)
- **Core Orchestration Flow** — core_store, src_modules_synthesisengine_info, src_modules_audioengine_info, src_modules_contextmanager_info [EXTRACTED 1.00]
- **App Bootstrap Sequence** — src_app_appbootstrap, src_modules_devicereadiness_info, src_modules_audioengine_info, src_modules_synthesisengine_info [EXTRACTED 0.90]
- **Background Processing Pattern** — src_modules_backgroundsynthesis_info, src_shared_hooks_info, core_store [EXTRACTED 0.85]

## Communities (62 total, 29 thin omitted)

### Community 0 - "Synthesis Pipeline"
Cohesion: 0.05
Nodes (39): formatQueueTime(), selectQueueView(), jobs, MAX_PROMPT_BYTES, MAX_SUMMARY_BYTES, prefix(), splitUtf8(), suffix() (+31 more)

### Community 1 - "Navigation and Preferences"
Cohesion: 0.06
Nodes (45): AppShell(), NoteEditorState, styles, AppRoute, getSharedContentRouteAction(), NavigationItem, primaryNavigationItems, PrimaryRoute (+37 more)

### Community 2 - "Context and Backups"
Cohesion: 0.11
Nodes (15): AppendThoughtOptions, BackupNote, BackupTopic, ContextManager, hashBackupNote(), isRecord(), LibraryBackup, optionalBackupString() (+7 more)

### Community 3 - "Automatic Reminders"
Cohesion: 0.10
Nodes (35): AutomaticRemindersSection(), mount(), state(), toggle(), cancelDeletedNotes(), decodeState(), getReminderState(), isAutomaticReminderSupported() (+27 more)

### Community 4 - "Import and Headset Capture"
Cohesion: 0.09
Nodes (37): ACTIVE_RECORDING_STATES, audioEngine, buildImportSourceMetadata(), capturesByNoteId, EMPTY_AUDIO_READINESS, getModelBlockedReason(), getSelectedModel(), getSelectedModelResourceBlockReason() (+29 more)

### Community 5 - "Model Installation"
Cohesion: 0.12
Nodes (38): activeModelDownloads, canResumeAndroidDownload(), createInstallRecord(), downloadAndroidModelRanges(), downloadSynthesisModel(), downloadSynthesisModelLocked(), emitDownloadProgress(), ensureModelsDirectory() (+30 more)

### Community 6 - "Thread and Search Views"
Cohesion: 0.10
Nodes (26): buildThreadId(), formatUpdatedAtLabel(), sameDay(), selectNoteSearchResults(), selectRecentThreads(), THREAD_ICONS, NoteSearchResult, RecentThreadIcon (+18 more)

### Community 7 - "Retained Audio Recovery"
Cohesion: 0.16
Nodes (14): { initWhisper }, files, acknowledgeRecording(), describeRecording(), RECORDING_PCM_FORMAT, recordingNoteId(), recoverRecordings(), repairRecordingHeader() (+6 more)

### Community 8 - "Capture UI and Readiness"
Cohesion: 0.17
Nodes (16): styles, CaptureComposerViewProps, styles, styles, AudioReadiness, styles, SourceCaptureTimeline(), styles (+8 more)

### Community 9 - "Synthesis Processing Queue"
Cohesion: 0.16
Nodes (5): ensureQueueSubscription(), scheduleQueuedSynthesisOnce(), syncQueueStateToStore(), syncStoreToQueueState(), ProcessingQueueManager

### Community 10 - "App Chrome and Illustrations"
Cohesion: 0.13
Nodes (21): CaptureIllustration(), FirstRunTutorial(), FlowStep(), ModelProgress(), OrganizationIllustration(), ResearchIllustration(), STEPS, styles (+13 more)

### Community 12 - "Settings Diagnostics"
Cohesion: 0.19
Nodes (20): AssistantShortcutsSection(), CaptureModesSection(), DiagnosticsSection(), DiagnosticsSectionProps, styles, Model, ModelManagementSection(), styles (+12 more)

### Community 13 - "Device Readiness and Models"
Cohesion: 0.11
Nodes (19): closestModelId(), ModelOption, recommendModelId(), models, assessDeviceReadiness(), DeviceReadinessNativeModule, finiteNumber(), formatBytesAsGiB() (+11 more)

### Community 14 - "Queue UI and Design Tokens"
Cohesion: 0.17
Nodes (15): SourceMode, styles, QueueJobCard(), styles, QueueList(), styles, QueueScreen(), styles (+7 more)

### Community 15 - "Assistant Shortcuts"
Cohesion: 0.14
Nodes (8): styles, styles, ThreadCard(), styles, models, styles, ShortcutsSetupButton(), ShortcutsSetupButtonProps

### Community 16 - "Audio Setup and Downloads"
Cohesion: 0.12
Nodes (4): selectSettingsViewModel(), AudioEngine, AudioReadiness, WhisperModelDownloadProgress

### Community 17 - "Design System and Branding"
Cohesion: 0.17
Nodes (11): styles, CardVariant, styles, stylesByVariant, colors, ColorToken, iosCardShadow, shadows (+3 more)

### Community 18 - "Store Tests"
Cohesion: 0.11
Nodes (18): mockConfigure, mockDeleteRetainedAudioFile, mockDrainQuickTextOutbox, mockGetCaptureInputLabel, mockInitialize, mockInitializeModels, mockLoadAppPreferences, mockRecoverInterruptedRecordings (+10 more)

### Community 19 - "Readiness and Capture Status"
Cohesion: 0.23
Nodes (10): describeReadiness(), DeviceReadinessNotice(), styles, RecentThreadList(), getCaptureStatus(), getModelDownloadState(), ReflectionsScreen(), styles (+2 more)

### Community 20 - "Model Verification"
Cohesion: 0.21
Nodes (14): canResume(), downloadRanges(), downloadWhisperModel(), fileSize(), getWhisperModelPath(), installWhisperModel(), isWhisperModelInstalled(), removePath() (+6 more)

### Community 21 - "Quick Text Capture"
Cohesion: 0.19
Nodes (9): CONTEXT_PATH, LEGACY_CONTEXT_PATH, useAppBootstrap(), drain(), drainQuickTextOutbox(), QuickTextEntry, QuickTextNativeModule, entry (+1 more)

### Community 22 - "Voice Import Processing"
Cohesion: 0.16
Nodes (11): ImportPreview, ImportSourceKind, cleanupImportedVoiceFile(), preview, deleteImportedVoiceFile(), exportLibraryBackupFile(), pickLibraryBackupFile(), pickVoiceFile() (+3 more)

### Community 23 - "Background Synthesis Scheduling"
Cohesion: 0.32
Nodes (9): iosNativeModule, nativeModule, reportQueuedSynthesisResult(), scheduleModelDownloads(), scheduleQueuedSynthesis(), scheduleUserInitiatedModelDownload(), takePendingBackgroundSynthesisRequest(), runBackgroundSynthesisTask() (+1 more)

### Community 24 - "Background Synthesis Tests"
Cohesion: 0.15
Nodes (12): mockAudioReadiness, mockDownloadModel, mockDownloadWhisperModel, mockHydratePreferences, mockInitializeEngine, mockLoadContext, mockModels, mockQueueInboxForSynthesis (+4 more)

### Community 25 - "Release Scope Tests"
Cohesion: 0.18
Nodes (10): mockHeadset, mockInitializeModels, mockPermission, mockRecoverInterruptedRecordings, mockStartRecording, mockStopRecording, mockTranscribeFile, mockWakeWord (+2 more)

### Community 26 - "Permission Requests"
Cohesion: 0.35
Nodes (6): EMPTY_AUDIO_READINESS, requestAudioPermissions(), requestBackgroundNotificationPermission(), requestLockScreenCapturePermissions(), requestModelDownloadNotificationPermission(), requestRecordingNotificationPermission()

### Community 27 - "Bootstrap Tests"
Cohesion: 0.20
Nodes (8): mockHydratePreferences, mockInitializeEngine, mockLoadContext, mockSetCaptureSetting, mockSetPath, mockStartCapture, mockStopCapture, {
  useAppBootstrap,
  CONTEXT_PATH,
  LEGACY_CONTEXT_PATH,
}

### Community 28 - "Voice File Selection"
Cohesion: 0.24
Nodes (8): VoiceFileSelection, ALLOWED_VOICE_IMPORT_EXTENSIONS, ALLOWED_VOICE_IMPORT_LABEL, describeVoiceImportSource(), isSupportedVoiceImportPath(), MAX_VOICE_IMPORT_BYTES, MAX_VOICE_IMPORT_SIZE_MB, normalizeVoiceImportPath()

### Community 29 - "Capture State and Settings"
Cohesion: 0.28
Nodes (9): ImportDraft, AppState, RecordingState, CaptureModesSectionProps, ModelManagementSectionProps, SettingsScreenProps, BackupMergeResult, DeviceReadinessAssessment (+1 more)

### Community 31 - "Note Editor UI"
Cohesion: 0.25
Nodes (6): NoteEditorScreenProps, styles, ButtonVariant, styles, stylesByVariant, stylesTextByVariant

### Community 33 - "Feature Architecture Docs"
Cohesion: 0.25
Nodes (8): AppShell, src/features/import Architecture, src/features/noteEditor Architecture, src/features/queue Architecture, src/features/reflections Architecture, src/features/settings Architecture, src/features/threads Architecture, src/shared/utils Architecture

### Community 34 - "App and Module Architecture"
Cohesion: 0.33
Nodes (6): AppBootstrap, src/features Architecture, src/modules/AudioEngine Architecture, src/modules/BackgroundSynthesis Architecture, src/modules/ContextManager Architecture, src/modules/SynthesisEngine Architecture

### Community 37 - "Quick Capture Request Tests"
Cohesion: 0.70
Nodes (3): CaptureRequestHarness(), Harness(), useQuickCaptureRequest()

## Knowledge Gaps
- **30 isolated node(s):** `src Architecture`, `src/app Architecture`, `App`, `navigation`, `src/components Architecture` (+25 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 287 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **29 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `useAppStore` connect `Import and Headset Capture` to `Synthesis Pipeline`, `Navigation and Preferences`, `Context and Backups`, `Automatic Reminders`, `Model Installation`, `Quick Capture Request Tests`, `Retained Audio Recovery`, `Synthesis Processing Queue`, `Audio Engine`, `Device Readiness and Models`, `Queue UI and Design Tokens`, `Audio Setup and Downloads`, `Model Verification`, `Quick Text Capture`, `Voice Import Processing`, `Background Synthesis Scheduling`, `Permission Requests`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `useAppStore` (e.g. with `.deleteRetainedAudioFile()` and `.downloadWhisperModel()`) actually correct?**
  _`useAppStore` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `src Architecture`, `src/app Architecture`, `App` to the rest of the system?**
  _30 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Synthesis Pipeline` be split into smaller, more focused modules?**
  _Cohesion score 0.0526195378631892 - nodes in this community are weakly interconnected._
- **Why does `ContextManager` connect `Context and Backups` to `Synthesis Pipeline`, `Navigation and Preferences`, `Automatic Reminders`, `Import and Headset Capture`, `Thread and Search Views`, `Quick Text Capture`, `Background Synthesis Scheduling`, `Background Synthesis Tests`, `Permission Requests`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Should `Navigation and Preferences` be split into smaller, more focused modules?**
  _Cohesion score 0.06151062867480778 - nodes in this community are weakly interconnected._
- **Why does `AudioEngineImpl` connect `Audio Engine` to `Import and Headset Capture`, `Retained Audio Recovery`, `Audio Setup and Downloads`, `Model Verification`, `Permission Requests`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._