import Foundation
import React
import AVFoundation
import MediaPlayer
import UIKit
import BackgroundTasks

final class BackgroundSynthesisTaskCoordinator {
  static let shared = BackgroundSynthesisTaskCoordinator()
  static let identifier = "com.meharaj.contextengine.background-synthesis"

  private let stateQueue = DispatchQueue(label: "com.meharaj.contextengine.background-synthesis")
  private var activeTask: BGProcessingTask?
  private var requestPending = false

  func register() {
    BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.identifier, using: .main) { [weak self] task in
      guard let processingTask = task as? BGProcessingTask else {
        task.setTaskCompleted(success: false)
        return
      }
      self?.begin(processingTask)
    }
  }

  func schedule() throws {
    let request = BGProcessingTaskRequest(identifier: Self.identifier)
    request.requiresNetworkConnectivity = false
    request.requiresExternalPower = false
    try BGTaskScheduler.shared.submit(request)
  }

  func takePendingRequest() -> Bool {
    stateQueue.sync {
      guard requestPending else { return false }
      requestPending = false
      return true
    }
  }

  func finish(retry: Bool) -> Bool {
    let task = stateQueue.sync { () -> BGProcessingTask? in
      defer {
        activeTask = nil
        requestPending = false
      }
      return activeTask
    }
    guard let task else { return false }
    if retry { try? schedule() }
    task.setTaskCompleted(success: !retry)
    return true
  }

  private func begin(_ task: BGProcessingTask) {
    stateQueue.sync {
      activeTask = task
      requestPending = true
    }
    task.expirationHandler = { [weak self, weak task] in
      guard let self, let task else { return }
      let expired = self.stateQueue.sync { () -> Bool in
        guard self.activeTask === task else { return false }
        self.activeTask = nil
        self.requestPending = false
        return true
      }
      guard expired else { return }
      try? self.schedule()
      task.setTaskCompleted(success: false)
    }
    DispatchQueue.main.async {
      EventEmitter.shared?.sendBackgroundSynthesisRequested()
    }
  }
}

@objc(EventEmitter)
class EventEmitter: RCTEventEmitter {
  // Keep native voice intake off alongside src/core/releaseCapabilities.ts.
  private let voiceIntegrationsReleased = false
  private let headsetTriggerReleased = false
  private let lockScreenHeadsetCaptureReleased = false
  public static var shared: EventEmitter?
  private let assistantCaptureEventName = "AssistantCaptureRequested"
  private let headsetTripleTapEventName = "VoiceCaptureRequested"
  private var headsetTriggerEnabled = false
  private var headsetListenerInstalled = false
  private var lockScreenHeadsetCaptureEnabled = false
  private var lastHeadsetCommandAt: TimeInterval = 0
  private let headsetCommandDebounceSeconds: TimeInterval = 1.5
  private var previousTrackCommandTarget: Any?
  private lazy var speechSynthesizer = AVSpeechSynthesizer()

  override init() {
    super.init()
    EventEmitter.shared = self
    guard voiceIntegrationsReleased else { return }
    
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleAssistantCaptureNotification(_:)),
      name: NSNotification.Name("AssistantCaptureRequested"),
      object: nil
    )

  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    if let target = previousTrackCommandTarget {
      MPRemoteCommandCenter.shared().previousTrackCommand.removeTarget(target)
    }
    UIApplication.shared.endReceivingRemoteControlEvents()
  }

  @objc func handleAssistantCaptureNotification(_ notification: Notification) {
    guard voiceIntegrationsReleased else { return }
    let content = notification.userInfo?["content"] as? String ?? ""
    UserDefaults.standard.removeObject(forKey: "PendingAssistantCapture")
    self.sendEvent(withName: assistantCaptureEventName, body: ["content": content])
  }

  @objc func consumePendingAssistantCapture(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard voiceIntegrationsReleased else {
      resolve(nil)
      return
    }
    let content = UserDefaults.standard.string(forKey: "PendingAssistantCapture")
    UserDefaults.standard.removeObject(forKey: "PendingAssistantCapture")
    resolve(content)
  }

  @objc func getPendingSharedContent(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    do {
      resolve(try SharedContentStore.read())
    } catch {
      reject("SHARED_CONTENT_READ_FAILED", "Could not read shared text", error)
    }
  }

  @objc func acknowledgeSharedContent(
    _ identifier: String,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    do {
      try SharedContentStore.acknowledge(identifier)
      resolve(true)
    } catch {
      reject("SHARED_CONTENT_ACK_FAILED", "Could not clear saved shared text", error)
    }
  }

  @objc func setHeadsetTriggerEnabled(
    _ enabled: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { resolve(false); return }
      guard self.headsetTriggerReleased else { resolve(false); return }
      self.headsetTriggerEnabled = enabled
      if !enabled && self.lockScreenHeadsetCaptureEnabled {
        self.lockScreenHeadsetCaptureEnabled = false
        try? self.configureLockScreenAudioSession(enabled: false)
        UIApplication.shared.endReceivingRemoteControlEvents()
      }
      if enabled && !self.headsetListenerInstalled {
        self.setupHeadsetTriggerListener()
        self.headsetListenerInstalled = true
      }
      self.updateHeadsetCommandEligibility()
      resolve(true)
    }
  }

  @objc func scheduleQueuedSynthesis(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    do {
      try BackgroundSynthesisTaskCoordinator.shared.schedule()
      resolve(true)
    } catch {
      reject("BACKGROUND_SYNTHESIS_SCHEDULE_FAILED", "Could not schedule idle synthesis.", error)
    }
  }

  @objc func takePendingBackgroundSynthesisRequest(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    resolve(BackgroundSynthesisTaskCoordinator.shared.takePendingRequest())
  }

  @objc func reportQueuedSynthesisResult(
    _ retry: Bool,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    resolve(BackgroundSynthesisTaskCoordinator.shared.finish(retry: retry))
  }

  @objc func setLockScreenCaptureEnabled(
    _ enabled: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard headsetTriggerReleased && lockScreenHeadsetCaptureReleased else {
      resolve(false)
      return
    }
    guard !enabled || headsetTriggerEnabled else {
      resolve(false)
      return
    }
    DispatchQueue.main.async { [weak self] in
      guard let self else {
        resolve(false)
        return
      }

      do {
        try self.configureLockScreenAudioSession(enabled: enabled)
        self.lockScreenHeadsetCaptureEnabled = enabled
        if enabled {
          UIApplication.shared.beginReceivingRemoteControlEvents()
        } else {
          UIApplication.shared.endReceivingRemoteControlEvents()
        }
        self.updateHeadsetCommandEligibility()
        resolve(true)
      } catch {
        reject(
          "LOCK_SCREEN_CAPTURE_ERROR",
          "Failed to update lock-screen headset capture: \(error.localizedDescription)",
          error
        )
      }
    }
  }

  private func setupHeadsetTriggerListener() {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(updateHeadsetCommandEligibility),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(updateHeadsetCommandEligibility),
      name: UIApplication.willResignActiveNotification,
      object: nil
    )

    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      UIApplication.shared.beginReceivingRemoteControlEvents()
      let previousTrackCommand = MPRemoteCommandCenter.shared().previousTrackCommand
      self.previousTrackCommandTarget = previousTrackCommand.addTarget { [weak self] _ in
        DispatchQueue.main.async {
          self?.emitHeadsetCommandIfEligible()
        }
        return .success
      }
      self.updateHeadsetCommandEligibility()
    }
  }

  private func configureLockScreenAudioSession(enabled: Bool) throws {
    let session = AVAudioSession.sharedInstance()

    if enabled {
      try session.setCategory(
        .playAndRecord,
        mode: .spokenAudio,
        options: [.allowBluetooth, .allowBluetoothA2DP]
      )
      try session.setActive(true)
      return
    }

    try session.setActive(false, options: [.notifyOthersOnDeactivation])
  }

  /// EarPods and compatible headsets map a triple press to one previous/skip-back command.
  /// We do not publish fake Now Playing metadata or start silent playback. iOS may deliver a
  /// command only while the app is an eligible target, including the explicitly enabled lock-screen route.
  @objc private func updateHeadsetCommandEligibility() {
    MPRemoteCommandCenter.shared().previousTrackCommand.isEnabled =
      headsetTriggerEnabled && (lockScreenHeadsetCaptureEnabled || UIApplication.shared.applicationState == .active)
  }

  private func emitHeadsetCommandIfEligible() {
    let appIsActive = UIApplication.shared.applicationState == .active
    guard headsetTriggerEnabled && (appIsActive || lockScreenHeadsetCaptureEnabled) else {
      return
    }

    let now = Date().timeIntervalSince1970
    if now - lastHeadsetCommandAt < headsetCommandDebounceSeconds {
      return
    }

    lastHeadsetCommandAt = now
    sendEvent(withName: headsetTripleTapEventName, body: nil)
  }

  @objc func announceGuidance(_ text: String) {
    guard voiceIntegrationsReleased else { return }
    guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
      return
    }

    let utterance = AVSpeechUtterance(string: text)
    utterance.rate = AVSpeechUtteranceDefaultSpeechRate
    utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
    speechSynthesizer.speak(utterance)
  }

  func sendBackgroundSynthesisRequested() {
    sendEvent(withName: "BackgroundSynthesisRequested", body: nil)
  }

  override func supportedEvents() -> [String]! {
    return [assistantCaptureEventName, headsetTripleTapEventName, "IncomingSharedContentAvailable", "BackgroundSynthesisRequested"]
  }

  override static func requiresMainQueueSetup() -> Bool {
    return true
  }
}
