# Though-notes-on-device-AI

Thought Notes is a local-first notes app for iOS and Android. The mobile source lives in [`ContextEngine/`](ContextEngine/).

[**Get Thought Notes on Google Play**](https://play.google.com/store/apps/details?id=com.meharaj.contextengine) · [Product page](https://ai-co.work/thought-notes)

- Capture typed notes, paste text, or start a voice note in the app. Android also records directly from its home-screen widget. The iOS widget opens the app for capture.
- Transcribe speech and organize notes into topics on device. Notes are saved to Inbox first, so originals remain available if AI processing fails.
- Search, edit, and share saved notes, export or restore a JSON backup, and opt in to local task reminders.

## See Thought Notes in action

[![Play the Thought Notes Android walkthrough](https://i.ytimg.com/vi/ZtnhYThfk2M/hqdefault.jpg)](https://www.youtube.com/watch?v=ZtnhYThfk2M)

The 1:53 walkthrough covers voice notes, the Quick Capture widget, topic organization, search, and Android Meeting mode. [Watch on YouTube](https://www.youtube.com/watch?v=ZtnhYThfk2M)

### Android screenshots

<img src="ContextEngine/android/store-assets/screenshots/phone-01-organized-topic-home.jpg" alt="Thought Notes home screen with notes organized into topics" width="240"> <img src="ContextEngine/android/store-assets/screenshots/phone-02-topic-details.jpg" alt="Thought Notes topic view with an original note and its AI summary" width="240">

## Development

Start in `ContextEngine/`. See the [app README](ContextEngine/README.md) for setup, model downloads, and validation. See [contributing](CONTRIBUTING.md) for development guidelines.

- [App behavior](ContextEngine/app-behaviour.md)
- [Project architecture](ContextEngine/project-architecture.md)
- [Implementation and release tracker](ContextEngine/implementation/index.md)
- [Roadmap](ROADMAP.md)

## Agent skill for real-device QA

[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-open%20standard-111827)](https://agentskills.io/specification)
[![skills.sh](https://skills.sh/b/meharajM/Though-notes-on-device-AI)](https://skills.sh/meharajM/Though-notes-on-device-AI)

```sh
npx skills add meharajM/Though-notes-on-device-AI@real-device-qa -g -y
```

The [real-device-qa skill](skills/real-device-qa/SKILL.md) requires a connected iOS device and WebDriverAgent.

## License

[MIT](LICENSE)
