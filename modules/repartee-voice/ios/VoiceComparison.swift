import AVFoundation
import os
import UIKit

#if canImport(PhononCore)
import PhononCore
#endif

enum VoiceComparison: String {
  case martha, phonon

  static var marthaVoice: AVSpeechSynthesisVoice? {
    let english = SpeechPreferences.voices.filter { voice in
      SpeechPreferences.sameLocale(voice.language, "en-GB") &&
        (voice.name.localizedCaseInsensitiveContains("Martha") ||
          voice.identifier.localizedCaseInsensitiveContains("siri_martha"))
    }
    return english.first { $0.identifier == "com.apple.ttsbundle.siri_Martha_en-GB_premium" }
      ?? english.filter { $0.quality != .default }.max { $0.quality.rawValue < $1.quality.rawValue }
  }

  static var modelURL: URL? {
    #if canImport(PhononCore)
    if #available(iOS 18.0, *) {
      return Bundle.main.url(forResource: "phonon-31m-en-coreml", withExtension: nil,
                             subdirectory: "ReparteePhononAssets")
    }
    #endif
    return nil
  }

  #if canImport(PhononCore)
  @available(iOS 18.0, *)
  static func preparePhonon(from source: URL) async throws -> Phonon {
    let install = Task.detached(priority: .userInitiated) {
      let target = URL.applicationSupportDirectory.appendingPathComponent("ReparteePhonon")
      return try PhononModels.install(bundled: source, to: target)
    }
    let directory = try await install.value
    try Task.checkCancellation()
    let model = try await Phonon.load(models: directory, language: .english, computeUnit: .cpu)
    try Task.checkCancellation()
    try await model.setVoice("Maeve")
    await model.setSeed(1)
    return model
  }
  #endif
}

struct VoiceComparisonError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

// Both synthesizers feed the same player and mixer. Observe their first non-silent
// output on the audio render callback, rather than comparing engine-specific events.
final class VoiceComparisonPlayback: @unchecked Sendable {
  private let apple = AVSpeechSynthesizer()
  private let player = AVAudioPlayerNode()
  private let firstRender = OSAllocatedUnfairLock(initialState: false)
  private let requested = AVAudioTime.seconds(forHostTime: mach_absolute_time())
  private let started: (Double) -> Void
  private let finished: (String?) -> Void
  private var engine: AVAudioEngine?
  private var appleConverter: AVAudioConverter?
  private var producer: Task<Void, Never>?
  private var active = true
  private var pendingBuffers = 0
  private var inputFinished = false
  private var renderedSpeech = false

  init(started: @escaping (Double) -> Void, finished: @escaping (String?) -> Void) {
    self.started = started
    self.finished = finished
    apple.usesApplicationAudioSession = true
  }

  func speakApple(_ text: String, voice: AVSpeechSynthesisVoice) {
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = voice
    utterance.rate = AVSpeechUtteranceDefaultSpeechRate
    apple.write(utterance) { [weak self] buffer in
      guard let pcm = buffer as? AVAudioPCMBuffer else { return }
      DispatchQueue.main.async {
        guard let self, self.active else { return }
        if pcm.frameLength == 0 { self.finishInput() }
        else { self.enqueueApple(pcm) }
      }
    }
  }

  #if canImport(PhononCore)
  @available(iOS 18.0, *)
  func speakPhonon(_ text: String, model: Phonon) {
    guard let format = AVAudioFormat(standardFormatWithSampleRate: Phonon.sampleRate, channels: 1) else {
      finished("Could not create the Phonon audio format.")
      return
    }
    producer = Task { @MainActor [weak self] in
      do {
        for try await frame in model.stream(text) {
          guard let self, active, !Task.isCancelled else { return }
          guard !frame.isEmpty else { continue }
          guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frame.count)),
                let samples = buffer.floatChannelData?[0] else {
            throw VoiceComparisonError("Could not buffer Phonon audio.")
          }
          buffer.frameLength = buffer.frameCapacity
          frame.withUnsafeBufferPointer { source in
            if let address = source.baseAddress { samples.update(from: address, count: source.count) }
          }
          enqueue(buffer)
        }
        self?.finishInput()
      } catch {
        guard let self, active, !Task.isCancelled else { return }
        finished(String(describing: error))
      }
    }
  }
  #endif

  func stop() {
    active = false
    producer?.cancel()
    producer = nil
    apple.stopSpeaking(at: .immediate)
    if let engine {
      engine.mainMixerNode.removeTap(onBus: 0)
      player.stop()
      engine.stop()
      self.engine = nil
    }
  }

  private func enqueueApple(_ input: AVAudioPCMBuffer) {
    if input.format.isStandard { enqueue(input); return }
    if appleConverter == nil,
       let output = AVAudioFormat(standardFormatWithSampleRate: input.format.sampleRate,
                                  channels: input.format.channelCount) {
      appleConverter = AVAudioConverter(from: input.format, to: output)
    }
    guard let converter = appleConverter,
          let buffer = AVAudioPCMBuffer(pcmFormat: converter.outputFormat, frameCapacity: input.frameLength) else {
      finished("Could not convert Martha’s audio to the comparison player format.")
      return
    }
    do {
      try converter.convert(to: buffer, from: input)
      enqueue(buffer)
    } catch {
      finished("Could not convert Martha’s audio to the comparison player format.")
    }
  }

  private func enqueue(_ buffer: AVAudioPCMBuffer) {
    guard active else { return }
    do {
      if engine == nil { try startEngine(format: buffer.format) }
      pendingBuffers += 1
      player.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { [weak self] _ in
        DispatchQueue.main.async {
          guard let self, self.active else { return }
          self.pendingBuffers -= 1
          self.finishIfDrained()
        }
      }
      if !player.isPlaying { player.play() }
    } catch {
      finished("Could not start comparison playback. Check your audio output and try again.")
    }
  }

  private func startEngine(format: AVAudioFormat) throws {
    let engine = AVAudioEngine()
    engine.attach(player)
    let mixer = engine.mainMixerNode
    engine.connect(player, to: mixer, format: format)
    mixer.installTap(onBus: 0, bufferSize: 256, format: nil) { [weak self] buffer, time in
      self?.detectFirstSpeech(buffer, at: time)
    }
    self.engine = engine
    engine.prepare()
    try engine.start()
  }

  private func detectFirstSpeech(_ buffer: AVAudioPCMBuffer, at time: AVAudioTime) {
    guard !firstRender.withLock({ $0 }), let channel = buffer.floatChannelData?[0] else { return }
    let frames = UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength))
    guard let frame = frames.firstIndex(where: { abs($0) >= 0.001 }) else { return }
    firstRender.withLock { $0 = true }
    let firstFrame = time.isHostTimeValid
      ? AVAudioTime.seconds(forHostTime: time.hostTime) + Double(frame) / buffer.format.sampleRate
      : AVAudioTime.seconds(forHostTime: mach_absolute_time())
    let elapsed = max(0, (firstFrame - requested) * 1000)
    DispatchQueue.main.async { [weak self] in
      guard let self, self.active else { return }
      self.renderedSpeech = true
      self.started(elapsed)
    }
  }

  private func finishInput() {
    inputFinished = true
    finishIfDrained()
  }

  private func finishIfDrained() {
    guard active, inputFinished, pendingBuffers == 0 else { return }
    finished(renderedSpeech ? nil : "The comparison voice produced no audible sample.")
  }
}
