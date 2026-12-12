import AppIntents

@available(iOS 16.0, *)
struct CaptureThoughtIntent: AppIntent {
    static var title: LocalizedStringResource = "Capture Thought"
    static var description = IntentDescription("Sends text into Thought Notes through Siri or Shortcuts.")

    static var isDiscoverable: Bool = false
    static var openAppWhenRun: Bool = true

    static var parameterSummary: some ParameterSummary {
        Summary("Capture \(\.$content)")
    }

    @Parameter(title: "Content")
    var content: String

    @MainActor
    func perform() async throws -> some IntentResult {
        _ = try SharedContentStore.save(content, sourceKind: "assistant")
        NotificationCenter.default.post(
            name: NSNotification.Name("IncomingSharedContentAvailable"),
            object: nil
        )
        return .result()
    }
}

#if CONTEXT_ENGINE_VOICE_FUTURE
@available(iOS 16.0, *)
struct ContextEngineShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CaptureThoughtIntent(),
            phrases: [
                "Add \(\.$content) to \(.applicationName)",
                "Capture \(\.$content) with \(.applicationName)"
            ],
            shortTitle: "Capture Thought",
            systemImageName: "mic.fill"
        )
    }
}
#endif
