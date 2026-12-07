import AVFoundation
import Foundation
import Speech

enum SpeechPlaybackEngine: String, Codable {
  case apple, phonon
}

struct SpeechPreferences: Codable {
  static let key = "repartee.speech.preferences.v1"
  var engine = "automatic"
  var recognitionLocale = "en-US"
  var voiceLocale = "en-US"
  var voiceIdentifier = ""
  var rate = 1.0
  var playbackEngine: SpeechPlaybackEngine? = nil

  static var saved: SpeechPreferences {
    guard let data = UserDefaults.standard.data(forKey: key),
          let value = try? JSONDecoder().decode(Self.self, from: data),
          ["automatic", "advanced", "standard"].contains(value.engine),
          (0.75...1.25).contains(value.rate), !value.recognitionLocale.isEmpty,
          !value.voiceLocale.isEmpty else { return Self() }
    return value
  }

  func save() throws {
    UserDefaults.standard.set(try JSONEncoder().encode(self), forKey: Self.key)
  }

  var dictionary: [String: Any] {
    ["engine": engine, "recognitionLocale": recognitionLocale, "voiceLocale": voiceLocale,
     "voiceIdentifier": voiceIdentifier, "rate": rate,
     "playbackEngine": (playbackEngine ?? .apple).rawValue]
  }

  var effectivePlaybackEngine: SpeechPlaybackEngine {
    playbackEngine == .phonon && PhononVoice.modelURL != nil ? .phonon : .apple
  }

  static func sameLocale(_ lhs: String, _ rhs: String) -> Bool {
    lhs.replacingOccurrences(of: "_", with: "-").lowercased() == rhs.replacingOccurrences(of: "_", with: "-").lowercased()
  }

  static var voices: [AVSpeechSynthesisVoice] {
    AVSpeechSynthesisVoice.speechVoices().filter { voice in
      guard voice.identifier.hasPrefix("com.apple.") else { return false }
      if #available(iOS 17.0, *) {
        return !voice.voiceTraits.contains(.isNoveltyVoice) && !voice.voiceTraits.contains(.isPersonalVoice)
      }
      return true
    }
  }

  var selectedVoice: AVSpeechSynthesisVoice? {
    let installed = Self.voices
    if let selected = installed.first(where: { $0.identifier == voiceIdentifier && Self.sameLocale($0.language, voiceLocale) }) {
      return selected
    }
    let fallback = AVSpeechSynthesisVoice(language: voiceLocale)
    let matching = installed.filter { Self.sameLocale($0.language, voiceLocale) }
    if let fallback, matching.contains(where: { $0.identifier == fallback.identifier }),
       fallback.quality.rawValue == matching.map({ $0.quality.rawValue }).max() {
      return fallback
    }
    return matching
      .sorted { lhs, rhs in
        lhs.quality.rawValue == rhs.quality.rawValue ? lhs.name < rhs.name : lhs.quality.rawValue > rhs.quality.rawValue
      }.first ?? fallback
  }
}

struct AppleRecognitionSupport {
  var advancedAvailable = false
  var advancedLocale: Locale?
  var advancedInstalled = false
  var standardSupported = false
  var standardAvailable = false
  var effectiveEngine = "unavailable"

  static func read(_ preferences: SpeechPreferences) async -> Self {
    let legacy = SFSpeechRecognizer(locale: Locale(identifier: preferences.recognitionLocale))
    var value = Self()
    value.standardSupported = legacy?.supportsOnDeviceRecognition == true
    value.standardAvailable = legacy?.isAvailable == true
    if #available(iOS 26.0, *), SpeechTranscriber.isAvailable {
      value.advancedAvailable = true
      value.advancedLocale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: preferences.recognitionLocale))
      if let locale = value.advancedLocale {
        let transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
        value.advancedInstalled = await AssetInventory.status(forModules: [transcriber]) == .installed
      }
    }
    if preferences.engine != "standard", value.advancedInstalled { value.effectiveEngine = "advanced" }
    else if preferences.engine != "advanced", value.standardSupported { value.effectiveEngine = "standard" }
    return value
  }

  var dictionary: [String: Any] {
    ["advancedAvailable": advancedAvailable, "advancedSupported": advancedLocale != nil,
     "advancedInstalled": advancedInstalled, "standardSupported": standardSupported,
     "standardAvailable": standardAvailable, "effectiveEngine": effectiveEngine]
  }
}

protocol LocalSpeechCapture: AnyObject {
  func finish()
  func cancel()
}

/// Called only on the audio callback queue. Only a scalar leaves the callback;
/// microphone buffers stay with the recognizer and are never retained here.
enum SpeechAudioLevel {
  static func decibels(_ buffer: AVAudioPCMBuffer) -> Double? {
    guard let channels = buffer.floatChannelData, buffer.frameLength > 0 else { return nil }
    let frames = Int(buffer.frameLength)
    let stride = buffer.stride
    var sum = 0.0
    for frame in 0..<frames {
      let sample = Double(channels[0][frame * stride])
      sum += sample * sample
    }
    return 10 * log10(max(sum / Double(frames), 1e-10))
  }
}

/// Allows a completed Standard recognition task to be replaced without stopping
/// the microphone or racing its audio callback.
final class StandardSpeechInput: @unchecked Sendable {
  private let lock = NSLock()
  private var request: SFSpeechAudioBufferRecognitionRequest?

  func replace(_ request: SFSpeechAudioBufferRecognitionRequest?) {
    lock.lock(); defer { lock.unlock() }
    self.request = request
  }

  func append(_ buffer: AVAudioPCMBuffer) {
    lock.lock(); defer { lock.unlock() }
    request?.append(buffer)
  }
}

/// A single input engine spans the conversation. Frames have no consumer
/// between recognition turns, including while the partner is speaking.
final class SpeechAudioInput: @unchecked Sendable {
  private let engine = AVAudioEngine()
  private let lock = NSLock()
  private var receiver: AVAudioNodeTapBlock?
  private var hasTap = false

  var format: AVAudioFormat { engine.inputNode.outputFormat(forBus: 0) }

  func start() throws {
    let format = format
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw NSError(domain: "ReparteeSpeech", code: 1, userInfo: [NSLocalizedDescriptionKey: "The microphone route could not provide audio."])
    }
    engine.inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, time in
      guard let self else { return }
      lock.lock(); defer { lock.unlock() }
      receiver?(buffer, time)
    }
    hasTap = true
    engine.prepare()
    try engine.start()
  }

  func receive(_ receiver: AVAudioNodeTapBlock?) {
    lock.lock(); defer { lock.unlock() }
    self.receiver = receiver
  }

  func stop() {
    receive(nil)
    if hasTap { engine.inputNode.removeTap(onBus: 0); hasTap = false }
    engine.stop()
  }
}

struct SpeechTranscript {
  private struct Segment {
    let start: Double
    let end: Double
    let text: String
    let final: Bool
  }
  private var segments: [Segment] = []

  mutating func receive(start: Double, end: Double, text: String, final: Bool) {
    segments.removeAll { $0.start == start || ($0.start < end && $0.end > start) }
    segments.append(Segment(start: start, end: end, text: text, final: final))
    segments.sort { $0.start < $1.start }
  }

  func text(finalOnly: Bool) -> String {
    String(segments.filter { !finalOnly || $0.final }
      .map { $0.text.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }.joined(separator: " ").prefix(4000))
  }
}

/// The analyzer and result tasks are controlled on the main queue. The audio tap
/// only converts owned PCM buffers and yields them into a bounded input stream.
@available(iOS 26.0, *)
final class AdvancedSpeechCapture: LocalSpeechCapture, @unchecked Sendable {
  private let transcriber: SpeechTranscriber
  private let analyzer: SpeechAnalyzer
  private let update: (String, Bool, String?) -> Void
  private let activity: ((Double, TimeInterval) -> Void)?
  private var input: AsyncStream<AnalyzerInput>.Continuation?
  private var results: Task<Void, Never>?
  private var finalizing: Task<Void, Never>?
  private var transcript = SpeechTranscript()
  private var cancelled = false
  private var finishing = false

  init(locale: Locale, activity: ((Double, TimeInterval) -> Void)? = nil, update: @escaping (String, Bool, String?) -> Void) {
    transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
    analyzer = SpeechAnalyzer(modules: [transcriber])
    self.update = update
    self.activity = activity
  }

  @MainActor
  func start(sourceFormat: AVAudioFormat) async throws -> AVAudioNodeTapBlock {
    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber], considering: sourceFormat),
          let converter = AVAudioConverter(from: sourceFormat, to: format) else {
      throw NSError(domain: "ReparteeSpeech", code: 1, userInfo: [NSLocalizedDescriptionKey: "The microphone format is unavailable."])
    }
    let stream = AsyncStream<AnalyzerInput>(bufferingPolicy: .bufferingOldest(64)) { input = $0 }
    let continuation = input!
    try await analyzer.prepareToAnalyze(in: format)
    guard !cancelled else { throw CancellationError() }
    results = Task { @MainActor [weak self] in
      guard let self else { return }
      do {
        for try await result in transcriber.results {
          guard !cancelled else { return }
          let start = CMTimeGetSeconds(result.range.start)
          let end = CMTimeGetSeconds(CMTimeRangeGetEnd(result.range))
          transcript.receive(start: start, end: end, text: String(result.text.characters), final: result.isFinal)
          update(transcript.text(finalOnly: false), false, nil)
        }
        guard !cancelled else { return }
        let text = transcript.text(finalOnly: true)
        update(text, true, text.isEmpty ? "No words were recognized. Try another short sentence." : nil)
      } catch {
        guard !cancelled else { return }
        update("", false, "Advanced recognition stopped. Try again or select Standard in Recognition settings.")
      }
    }
    try await analyzer.start(inputSequence: stream)
    guard !cancelled else { throw CancellationError() }
    return makeAudioTap(sourceFormat: sourceFormat, format: format, converter: converter, continuation: continuation)
  }

  // Create the audio-thread callback outside MainActor isolation. Only its error
  // notifications hop to the main actor; PCM conversion stays on the audio thread.
  private func makeAudioTap(sourceFormat: AVAudioFormat, format: AVAudioFormat, converter: AVAudioConverter, continuation: AsyncStream<AnalyzerInput>.Continuation) -> AVAudioNodeTapBlock {
    let activity = self.activity
    return { [weak self] buffer, _ in
      if let activity, let level = SpeechAudioLevel.decibels(buffer) {
        let time = ProcessInfo.processInfo.systemUptime
        DispatchQueue.main.async { activity(level, time) }
      }
      let capacity = AVAudioFrameCount(ceil(Double(buffer.frameLength) * format.sampleRate / sourceFormat.sampleRate) + 32)
      guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return }
      var consumed = false
      var error: NSError?
      converter.convert(to: output, error: &error) { _, status in
        if consumed { status.pointee = .noDataNow; return nil }
        consumed = true
        status.pointee = .haveData
        return buffer
      }
      if error != nil {
        Task { @MainActor [weak self] in
          guard let self, !cancelled else { return }
          update("", false, "The microphone audio could not be converted. Check the audio route and try again.")
        }
      } else if output.frameLength > 0, case .dropped = continuation.yield(AnalyzerInput(buffer: output)) {
        Task { @MainActor [weak self] in
          guard let self, !cancelled else { return }
          update("", false, "Recognition could not keep up with the microphone. Try another short turn.")
        }
      }
    }
  }

  private func stopInput() {
    input?.finish()
    input = nil
  }

  func finish() {
    guard !cancelled, !finishing else { return }
    finishing = true
    stopInput()
    finalizing = Task { @MainActor [weak self] in
      guard let self else { return }
      do { try await analyzer.finalizeAndFinishThroughEndOfInput() }
      catch {
        guard !cancelled else { return }
        update("", false, "Advanced recognition could not finalize this turn. Please try again.")
      }
    }
  }

  func cancel() {
    guard !cancelled else { return }
    cancelled = true
    transcript = SpeechTranscript()
    stopInput()
    results?.cancel()
    finalizing?.cancel()
    let analyzer = analyzer
    Task { await analyzer.cancelAndFinishNow() }
  }
}
