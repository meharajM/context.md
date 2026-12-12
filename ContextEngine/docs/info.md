# `docs` Architecture

Project documentation that supports implementation and validation.

## Current Documents

- `litert-evaluation.md`: LiteRT-only synthesis direction, model contract, iOS native setup, model download notes, and validation caveats.
- `assistant-intents.md`: supported Siri/Shortcuts invocation patterns and platform limits for assistant capture.
- `foreground-wake-word.md`: gated offline Sherpa-ONNX prototype, verified model provenance, PCM privacy, and release validation requirements.
- `real-device-qa-skill.md`: physical iPhone QA runbook backed by the project-local real-device QA skill and script.
- `release-credentials.md`: git-ignored release secret locations, local metadata variables, and the import/apply workflow for signing assets and policy text.
- `publish-readiness-plan.md`: phase-11 remediation workstreams, acceptance criteria, validation gates, and publisher-owned store requirements.
- `privacy-policy.md`: Android privacy policy for app- and widget-initiated capture with local transcription; public policy publication was verified on 2026-10-31.
- `store-submission-package.md`: draft App Store/Play listing copy, screenshot story, privacy declaration inputs, and submission checklists.
- `play-store-listing-agent-plan.md`: authoritative current Play listing draft, screenshot order, saved Console state, and safe update procedure for an AI agent.

## Agent Notes

- Keep docs aligned with actual code and tracker state.
- Device readiness requirements and scheduling limitations belong in `publish-readiness-plan.md` and `app-behaviour.md`; Android uses constrained WorkManager for idle synthesis retries, while iOS still retries on launch/foreground. Inbox remains the durable source of truth on both platforms.
- Do not document OpenAI, Ollama, or cloud synthesis paths as active.
- Do not claim Android NPU or background wake-word is implemented.
- Foreground wake-word code can exist while the release capability remains false; keep readiness, store activation, and product claims aligned with native/device QA evidence.

## Release scope and status

See the [app behavior roadmap](../app-behaviour.md) for supported capture and organization flows. The [release tracker](../implementation/index.md) records Android submissions, validation evidence, and remaining release gates.
