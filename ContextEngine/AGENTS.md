# Agent Instructions

These instructions apply to the `ContextEngine` project. Follow them before and after every coding change.

## App Identity and External Storage

- `ContextEngine` is the project/source name; `Thought Notes` is the user-facing name for the same app.
- Store this app's build outputs, caches, and QA artifacts on the external SSD at `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds`; reuse the existing paths/symlinks and record any artifact kept for later in `implementation/index.md` or `implementation/status.json`.
- Reusable paths: Android SDK `/Volumes/MAC_APPS/DeveloperTools/android-sdk`; Gradle home `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/gradle-home`; Android app output `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/android-app-build`; native CMake/Kotlin caches `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/android-native-caches`; Android AVD data `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/android-avd`; iOS device DerivedData `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/ios-device-deriveddata`; iOS simulator DerivedData `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/ios-simulator-deriveddata`; iOS simulator QA cache `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/ContextEngineSimDevices` (the prior `~/Library/Caches/ContextEngineSimDevices` path is now a symlink); release outputs and QA logs remain under `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds`.
- Keep `android/local.properties` and `ANDROID_HOME` pointed at the validated external Android SDK. Preserve the old SDK until the external copy and next build are verified; then reclaim the old app-specific copy.
- Set `TMPDIR=/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/tmp` for build, preflight, and QA commands that create temporary files; also set `JAVA_TOOL_OPTIONS=-Djava.io.tmpdir=/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/tmp` for Android Gradle builds. Android Gradle Plugin otherwise stages Prefab files under the system `/var/folders` temp path.
- Simulator-cache recovery copies from the 2026-11-22 relocation remain at `/Volumes/MAC_APPS/Meharaj-Storage-20261107/ContextEngineBuilds/ContextEngineSimDevices-original` and `~/Library/Caches/ContextEngineSimDevices-local-backup`; the latter is residual, and the canonical cache path is the SSD symlink above.
- Treat generated app artifacts as temporary: delete them when their task is complete if no later build or QA step will reuse them. Keep source, user data, the active SDK, and caches shared with unrelated projects intact.
- If the SSD is unavailable or lacks required free space, stop before writing large outputs to system storage; report the blocker.

## Required Reading Before Changes

1. Read `project-architecture.md` first for the compact full-project architecture and user-flow map.
2. Read `plan.md` for the product direction, MVP boundaries, and deferred work.
3. Read `implementation/status.json` first for the canonical current phase and project state.
4. For small-context or low-reasoning agents, read `implementation/SMALL_AGENT_HANDOFF.md` before any broad exploration.
5. Read only the matching phase object in `implementation/phases.json` unless the task explicitly requires broader history.
6. Read `implementation/README.md` and `implementation/index.md` for tracker workflow and human-readable state.
7. Read `app-behaviour.md` when the task changes user-facing behavior, roadmap scope, or QA expectations.
8. Read the relevant `info.md` files before editing a directory. At minimum:
   - Start with `info.md` at the project root.
   - Read each `info.md` along the path to the files being changed.
   - Read sibling module or feature `info.md` files when behavior crosses boundaries.

## Codebase Graph

- When `graphify-out/graph.json` exists, query it first for codebase exploration and dependency/data-flow questions (`graphify query "<question>"` from `ContextEngine/`). Use `graphify path` or `graphify explain` for specific nodes, then verify important details in source.
- After source-code changes, refresh the code graph from `ContextEngine/` with `graphify update .` and review its summary. For documentation or other non-code changes, use the Graphify skill's update flow.

## Product Behavior Source of Truth

- `app-behaviour.md` is the concise, feature-by-feature behavior contract for app development and publishing across iOS and Android. Read it before changing user-visible behavior or preparing a release.
- Keep it aligned with agreed product behavior. Update it in the same change when a feature's behavior, platform differences, or limitations change.
- If code and this contract disagree, resolve the mismatch explicitly; do not silently redefine product behavior. Use `implementation/status.json` and release records for implementation, QA, and publication evidence. Do not claim source-only or unverified behavior is shipped.

## Coding Change Rules

- Keep changes inside the current implementation phase unless the user explicitly requests otherwise.
- In multi-agent workflows, work on one tracker `slice` at a time and record slice evidence before starting another broad slice.
- Preserve the MVP safety invariant: every non-empty thought must persist, even when audio, LiteRT, or synthesis fails.
- Do not claim unimplemented behavior as complete. Treat `app-behaviour.md` as the product behavior authority and align tracker/docs before moving roadmap items into active implementation claims.
- Keep UI and feature components out of native/runtime details. Feature code should use store actions and selectors, not native modules directly.
- Keep native LiteRT access isolated behind `ios/ContextEngine/LiteRtModule.*` and `src/modules/SynthesisEngine/runtimes/LiteRtSynthesisRuntime.ts`.
- Do not commit large model binaries. Document source, license, size, and checksum for any model artifact.
- Avoid editing generated files, native build outputs, Gradle caches, Xcode user data, or vendored LiteRT-LM internals unless explicitly required.

## Required Updates After Changes

After any completed task that changes code, architecture, behavior, validation status, or project scope:

1. Update `project-architecture.md` whenever the project architecture, ownership boundaries, persistence semantics, runtime integrations, or primary user flows change.
2. Update the relevant directory `info.md` files so future agents understand the new architecture.
3. Update `implementation/status.json` with evidence, blocker, status, or phase advancement when implementation state changes (use `npm run update-status` to automate this).
4. Update `implementation/index.md` when the human-readable current state changes.
5. Update `implementation/phases.json` only when the phase task spec itself changes.
6. Update `docs/*` when user-facing setup, model, validation, platform, or runtime behavior changes.
7. Keep `README.md` aligned when the verified MVP behavior or setup commands change.

`project-architecture.md` is the mandatory small-agent architecture handoff. Keep it dense enough that a low-context agent can recover the whole system shape in one pass.

## Multi-Agent Handoff Rules

- Treat `implementation/status.json` and `implementation/phases.json` as the shared coordination contract.
- Use `implementation/SMALL_AGENT_HANDOFF.md` as the compact start-here file for small-context agents.
- Before editing, identify the current phase and the specific slice number being worked.
- Prefer completing one slice end-to-end: code, focused tests, docs/info updates, and `status.json` evidence.
- If a slice is only partially complete, add evidence that starts with `PARTIAL:` and includes remaining work.
- Do not silently start a later slice when an earlier slice is incomplete unless the user explicitly directs parallel work.
- Avoid overlapping ownership: if another agent has recorded active or partial work for a slice, inspect that evidence and continue it instead of starting a duplicate approach.
- Keep changes scoped to the slice touch areas unless the implementation requires a shared contract change; document shared contract changes in the relevant `info.md`.
- Never mark a phase `validated` unless the phase gate and validation commands have passed or an environment blocker is explicitly recorded.

## Validation Expectations

Use both focused validation and regression validation:

- During slice development, run the validation listed in the active phase.
- Before marking a slice done, committing, or advancing a phase, run broad regression validation.

Recommended commands:

```sh
node scripts/validate-current-phase.js
npm run validate:regression
npm run typecheck -- --pretty false
npm run lint
npm test -- --runInBand
```

`npm run validate:current-phase` is a focused phase gate; it is not a complete regression suite. `npm run validate:regression` is the non-lint broad regression gate. `npm run lint` remains required when the local ESLint environment is healthy.

Native validation such as `cd ios && bundle exec pod install` or `npm run ios` should be run when native iOS behavior changes and the environment supports it.

## QA Skill Workflow

- Treat user requests like "test", "validate", "QA", "real QA", "find issues", or "regression check" as explicit triggers to run QA workflows.
- Use the `qa` skill for interactive QA sessions and issue triage when available.
- For physical iOS QA, use the project-local `skills/real-device-qa/SKILL.md` workflow and prefer `npm run qa:real-device` for evidence-backed runs.
- Use `app-behaviour.md` as the canonical behavior oracle for test scenarios and expected outcomes.
- For QA passes, always report:
  - What was validated successfully.
  - What failed and exact failure evidence.
  - What was blocked by environment/tooling vs application behavior.
  - Severity-ordered findings with concrete reproduction steps.
- When QA uncovers a bug, prefer implementing the fix in the same turn when feasible, then rerun the relevant validations.
