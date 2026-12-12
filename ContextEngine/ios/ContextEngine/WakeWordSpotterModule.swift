import Foundation
import React
import SherpaOnnx

@objc(WakeWordSpotterModule)
final class WakeWordSpotterModule: RCTEventEmitter {
  private let stateLock = NSRecursiveLock()
  private var spotter: SherpaOnnxKeywordSpotterWrapper?
  private var isListening = false
  private var acceptedSampleCount: Int64 = 0

  override static func requiresMainQueueSetup() -> Bool {
    false
  }

  override func supportedEvents() -> [String]! {
    ["WakeWordDetected"]
  }

  @objc
  func isAvailable(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    let modelDirectory = Bundle.main.bundleURL.appendingPathComponent("wakeword", isDirectory: true)
    let requiredFiles = ["encoder.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt", "keywords.txt"]
    resolve(requiredFiles.allSatisfy { name in
      FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent(name).path)
    })
  }

  @objc
  func prepare(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    stateLock.lock()
    defer { stateLock.unlock() }

    if spotter != nil {
      resolve(true)
      return
    }

    let modelDirectory = Bundle.main.bundleURL.appendingPathComponent("wakeword", isDirectory: true)
    let encoder = modelDirectory.appendingPathComponent("encoder.onnx").path
    let decoder = modelDirectory.appendingPathComponent("decoder.onnx").path
    let joiner = modelDirectory.appendingPathComponent("joiner.onnx").path
    let tokens = modelDirectory.appendingPathComponent("tokens.txt").path
    let keywords = modelDirectory.appendingPathComponent("keywords.txt").path

    let requiredFiles = [encoder, decoder, joiner, tokens, keywords]
    guard requiredFiles.allSatisfy({ FileManager.default.fileExists(atPath: $0) }) else {
      reject("WAKE_WORD_MODEL_MISSING", "Wake-word model assets are missing from the app bundle", nil)
      return
    }

    let transducerConfig = sherpaOnnxOnlineTransducerModelConfig(
      encoder: encoder,
      decoder: decoder,
      joiner: joiner
    )
    let modelConfig = sherpaOnnxOnlineModelConfig(
      tokens: tokens,
      transducer: transducerConfig
    )
    let featureConfig = sherpaOnnxFeatureConfig(sampleRate: 16_000, featureDim: 80)
    var keywordConfig = sherpaOnnxKeywordSpotterConfig(
      featConfig: featureConfig,
      modelConfig: modelConfig,
      keywordsFile: keywords
    )
    spotter = SherpaOnnxKeywordSpotterWrapper(config: &keywordConfig)
    resolve(true)
  }

  @objc
  func start(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    stateLock.lock()
    defer { stateLock.unlock() }
    guard let spotter else {
      reject("WAKE_WORD_NOT_PREPARED", "Wake-word model has not been prepared", nil)
      return
    }
    spotter.reset()
    acceptedSampleCount = 0
    isListening = true
    resolve(nil)
  }

  @objc
  func acceptAudio(
    _ pcmBase64: String,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard let data = Data(base64Encoded: pcmBase64) else {
      reject("WAKE_WORD_INVALID_AUDIO", "PCM chunk was not valid base64", nil)
      return
    }

    var samples = [Float]()
    samples.reserveCapacity(data.count / 2)
    data.withUnsafeBytes { rawBytes in
      let bytes = rawBytes.bindMemory(to: UInt8.self)
      guard bytes.count >= 2 else { return }
      for index in stride(from: 0, to: bytes.count - 1, by: 2) {
        let value = UInt16(bytes[index]) | (UInt16(bytes[index + 1]) << 8)
        samples.append(Float(Int16(bitPattern: value)) / 32_768.0)
      }
    }

    var detectedKeyword: String?
    var keywordEndSampleIndex: Int64?
    stateLock.lock()
    if isListening, let spotter, !samples.isEmpty {
      spotter.acceptWaveform(samples: samples)
      acceptedSampleCount += Int64(samples.count)
      while spotter.isReady() {
        spotter.decode()
        let result = spotter.getResult()
        let keyword = result.keyword
        if !keyword.isEmpty {
          let count = Int(result.count)
          let rawTimestamp: Double? = {
            guard count > 0, let timestamps = result.result.pointee.timestamps else { return nil }
            return Double(timestamps[count - 1])
          }()
          if let lastTimestamp = rawTimestamp, lastTimestamp.isFinite {
            let postKeywordGuardSamples = Int64(16_000 * 0.15)
            keywordEndSampleIndex = min(
              acceptedSampleCount,
              max(0, Int64(lastTimestamp * 16_000) + postKeywordGuardSamples)
            )
          }
          spotter.reset()
          isListening = false
          detectedKeyword = keyword
          break
        }
      }
    }
    stateLock.unlock()

    if let detectedKeyword {
      var eventBody: [String: Any] = ["keyword": detectedKeyword]
      if let keywordEndSampleIndex {
        eventBody["keywordEndSampleIndex"] = Double(keywordEndSampleIndex)
      } else {
        eventBody["keywordEndSampleIndex"] = NSNull()
      }
      DispatchQueue.main.async { [weak self] in
        self?.sendEvent(withName: "WakeWordDetected", body: eventBody)
      }
    }
    resolve(nil)
  }

  @objc
  func stop(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    stateLock.lock()
    isListening = false
    spotter?.reset()
    stateLock.unlock()
    resolve(nil)
  }
}
