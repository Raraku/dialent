import AVFoundation
import ExpoModulesCore
import Speech
import UIKit

public final class ReparteeVoiceModule: Module {
  private var audio: VoiceExperiment?

  public func definition() -> ModuleDefinition {
    Name("ReparteeVoice")
    Events("onVoiceEvent")

    AsyncFunction("capabilities") {
      self.experiment().capabilities()
    }.runOnQueue(.main)

    AsyncFunction("requestPermissions") { (promise: Promise) in
      self.experiment().requestPermissions(promise)
    }.runOnQueue(.main)

    AsyncFunction("startCapture") { (operationId: String) in
      try self.experiment().startCapture(operationId)
    }.runOnQueue(.main)

    AsyncFunction("finishCapture") { (operationId: String) in
      self.audio?.finishCapture(operationId)
    }.runOnQueue(.main)

    AsyncFunction("play") { (operationId: String, text: String) in
      try self.experiment().play(operationId, text: text)
    }.runOnQueue(.main)

    AsyncFunction("stop") { (operationId: String) in
      self.audio?.stop(operationId)
    }.runOnQueue(.main)

    OnDestroy { [weak self] in
      guard let self else { return }
      DispatchQueue.main.async {
        self.audio?.stopAll(reason: "closed")
        self.audio = nil
      }
    }
  }

  // All state is accessed on the main queue. The audio tap only appends PCM to Apple Speech.
  private func experiment() -> VoiceExperiment {
    if let audio { return audio }
    let audio = VoiceExperiment { [weak self] event in
      self?.sendEvent("onVoiceEvent", event)
    }
    self.audio = audio
    return audio
  }
}

// Module entry points and delegate/notification updates are serialized on the main queue.
private final class VoiceExperiment: NSObject, AVSpeechSynthesizerDelegate, @unchecked Sendable {
  private final class Operation {
    let id: String
    var sequence = 0
    init(_ id: String) { self.id = id }
  }

  private let locale = Locale(identifier: "en-US")
  private let session = AVAudioSession.sharedInstance()
  private let synthesizer = AVSpeechSynthesizer()
  private let emit: ([String: Any?]) -> Void
  private var operation: Operation?
  private var engine: AVAudioEngine?
  private var hasTap = false
  private var recognizer: SFSpeechRecognizer?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var utterance: AVSpeechUtterance?
  private var deadline: DispatchWorkItem?
  private var ownsSession = false
  private var draining = false
  private var requestingPermissions = false
  private var lastPartial = ""

  init(emit: @escaping ([String: Any?]) -> Void) {
    self.emit = emit
    super.init()
    synthesizer.delegate = self
    synthesizer.usesApplicationAudioSession = true
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(backgrounded), name: UIApplication.willResignActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: session)
    center.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: session)
    center.addObserver(self, selector: #selector(audioReset), name: AVAudioSession.mediaServicesWereResetNotification, object: session)
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    // Releasing the engine and cancelling the task also covers a JS runtime teardown.
    deadline?.cancel()
    engine?.stop()
    task?.cancel()
    synthesizer.stopSpeaking(at: .immediate)
    if ownsSession { try? session.setActive(false, options: [.notifyOthersOnDeactivation]) }
  }

  func capabilities() -> [String: Any] {
    let speech = SFSpeechRecognizer(locale: locale)
    #if targetEnvironment(simulator)
      let simulator = true
    #else
      let simulator = false
    #endif
    return [
      "locale": "en-US",
      "localRecognition": speech?.supportsOnDeviceRecognition == true,
      "recognizerAvailable": speech?.isAvailable == true,
      "speechPermission": speechPermission,
      "microphonePermission": microphonePermission,
      "playbackAvailable": AVSpeechSynthesisVoice(language: "en-US") != nil,
      "simulator": simulator
    ]
  }

  func requestPermissions(_ promise: Promise) {
    guard UIApplication.shared.applicationState == .active, operation == nil, !requestingPermissions else {
      promise.reject("VOICE_BUSY", "Stop the current test and keep the app open before changing permissions.")
      return
    }
    guard Bundle.main.object(forInfoDictionaryKey: "NSMicrophoneUsageDescription") != nil,
          Bundle.main.object(forInfoDictionaryKey: "NSSpeechRecognitionUsageDescription") != nil else {
      promise.reject("VOICE_BUILD", "Install the development build with the voice permissions configured.")
      return
    }
    requestingPermissions = true
    let finish = {
      self.requestingPermissions = false
      promise.resolve(self.capabilities())
    }
    let requestSpeech = { (granted: Bool) in
      DispatchQueue.main.async {
        guard granted, self.speechPermission == "undetermined" else { finish(); return }
        SFSpeechRecognizer.requestAuthorization { _ in DispatchQueue.main.async(execute: finish) }
      }
    }
    if microphonePermission != "undetermined" {
      requestSpeech(microphonePermission == "granted")
    } else if #available(iOS 17.0, *) {
      AVAudioApplication.requestRecordPermission(completionHandler: requestSpeech)
    } else {
      session.requestRecordPermission(requestSpeech)
    }
  }

  private var speechPermission: String {
    switch SFSpeechRecognizer.authorizationStatus() {
    case .authorized: return "granted"
    case .denied: return "denied"
    case .restricted: return "restricted"
    case .notDetermined: return "undetermined"
    @unknown default: return "restricted"
    }
  }

  private var microphonePermission: String {
    if #available(iOS 17.0, *) {
      switch AVAudioApplication.shared.recordPermission {
      case .granted: return "granted"
      case .denied: return "denied"
      case .undetermined: return "undetermined"
      @unknown default: return "denied"
      }
    }
    switch session.recordPermission {
    case .granted: return "granted"
    case .denied: return "denied"
    case .undetermined: return "undetermined"
    @unknown default: return "denied"
    }
  }

  func startCapture(_ id: String) throws {
    try requireIdle()
    guard microphonePermission == "granted", speechPermission == "granted" else {
      throw failure("Allow microphone and speech recognition access first.")
    }
    guard let recognizer = SFSpeechRecognizer(locale: locale),
          recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else {
      throw failure("On-device English speech recognition is unavailable. The microphone stayed off.")
    }
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = true
    request.taskHint = .dictation
    let op = Operation(id)
    operation = op
    self.recognizer = recognizer
    self.request = request
    do {
      try session.setCategory(.record, mode: .measurement)
      try session.setActive(true)
      ownsSession = true
      guard session.isInputAvailable else { throw failure("There is no available microphone input.") }
      let engine = AVAudioEngine()
      self.engine = engine
      let input = engine.inputNode
      let format = input.outputFormat(forBus: 0)
      guard format.sampleRate > 0, format.channelCount > 0 else {
        throw failure("The microphone route could not provide audio.")
      }
      task = recognizer.recognitionTask(with: request) { [weak self, weak op] result, error in
        DispatchQueue.main.async {
          guard let self, let op, self.operation === op else { return }
          self.received(result, error: error, op: op)
        }
      }
      input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
        request.append(buffer)
      }
      hasTap = true
      engine.prepare()
      try engine.start()
    } catch {
      clear()
      if let error = error as? Exception { throw error }
      throw failure("Could not start the microphone. Check the audio route and try again.")
    }
    event(op, "capture.started")
    after(45, op: op) { experiment in experiment.finishCapture(id) }
  }

  func finishCapture(_ id: String) {
    guard let op = operation, op.id == id, let request, !draining else { return }
    draining = true
    releaseInput()
    request.endAudio()
    event(op, "capture.draining")
    after(3, op: op) { experiment in
      experiment.complete(op, kind: "error", detail: "No final speech result arrived. Try another short turn.")
    }
  }

  private func received(_ result: SFSpeechRecognitionResult?, error: Error?, op: Operation) {
    if let result {
      let text = String(result.bestTranscription.formattedString.prefix(4000))
      if result.isFinal, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        clear()
        event(op, "capture.final", fields: ["text": text])
        return
      }
      if !text.isEmpty, text != lastPartial {
        lastPartial = text
        event(op, "capture.partial", fields: ["text": text])
      }
      if result.isFinal {
        complete(op, kind: "error", detail: "No words were recognized. Try a short spoken sentence.")
        return
      }
    }
    if error != nil {
      complete(op, kind: "error", detail: "Local recognition stopped before a final result. Check permissions and the audio route, then try again.")
    }
  }

  func play(_ id: String, text: String) throws {
    try requireIdle()
    guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, text.utf16.count <= 1000,
          let voice = AVSpeechSynthesisVoice(language: "en-US") else {
      throw failure("An English playback voice and a short reply are needed.")
    }
    let op = Operation(id)
    operation = op
    do {
      try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
      try session.setActive(true)
      ownsSession = true
    } catch {
      clear()
      throw failure("Could not start playback. Check your audio output and try again.")
    }
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = voice
    utterance.rate = AVSpeechUtteranceDefaultSpeechRate
    self.utterance = utterance
    synthesizer.speak(utterance)
    if operation === op {
      after(60, op: op) { experiment in
        experiment.complete(op, kind: "error", detail: "Playback did not complete in time.")
      }
    }
  }

  func stop(_ id: String) {
    guard operation?.id == id else { return }
    stopAll(reason: "user")
  }

  func stopAll(reason: String) {
    guard let op = operation else { return }
    complete(op, kind: "stopped", detail: reason)
  }

  private func requireIdle() throws {
    guard UIApplication.shared.applicationState == .active else {
      throw failure("Keep Repartee in the foreground while testing voice.")
    }
    guard operation == nil, !requestingPermissions else {
      throw failure("Stop the current voice test before starting another.")
    }
  }

  private func failure(_ description: String) -> Exception {
    Exception(name: "VoiceExperimentError", description: description, code: "VOICE_UNAVAILABLE")
  }

  private func complete(_ op: Operation, kind: String, detail: String) {
    clear()
    event(op, kind, fields: ["detail": detail])
  }

  private func clear() {
    operation = nil
    deadline?.cancel()
    deadline = nil
    releaseInput()
    if !draining { request?.endAudio() }
    task?.cancel()
    task = nil
    request = nil
    recognizer = nil
    draining = false
    lastPartial = ""
    if utterance != nil {
      utterance = nil
      synthesizer.stopSpeaking(at: .immediate)
    }
    if ownsSession {
      ownsSession = false
      try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    }
  }

  private func releaseInput() {
    if hasTap {
      engine?.inputNode.removeTap(onBus: 0)
      hasTap = false
    }
    engine?.stop()
    engine = nil
  }

  private func after(_ seconds: Double, op: Operation, action: @escaping (VoiceExperiment) -> Void) {
    deadline?.cancel()
    let work = DispatchWorkItem { [weak self, weak op] in
      guard let self, let op, self.operation === op else { return }
      action(self)
    }
    deadline = work
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
  }

  private func event(_ op: Operation, _ kind: String, fields: [String: Any?] = [:]) {
    op.sequence += 1
    var payload = fields
    payload["operationId"] = op.id
    payload["sequence"] = op.sequence
    payload["kind"] = kind
    emit(payload)
  }

  @objc private func backgrounded() { stopOnMain(reason: "background") }
  @objc private func audioReset() { stopOnMain(reason: "audio reset", notifyWhileIdle: true) }
  @objc private func interrupted(_ note: Notification) {
    guard note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
    stopOnMain(reason: "audio interruption", notifyWhileIdle: true)
  }
  @objc private func routeChanged(_ note: Notification) {
    let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
    guard reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue ||
          reason == AVAudioSession.RouteChangeReason.newDeviceAvailable.rawValue else { return }
    stopOnMain(reason: "audio route changed", notifyWhileIdle: true)
  }

  private func stopOnMain(reason: String, notifyWhileIdle: Bool = false) {
    let stop: @Sendable () -> Void = { [weak self] in
      guard let self else { return }
      // Practice can be waiting for inference between native audio operations.
      if notifyWhileIdle && self.operation == nil {
        self.emit(["kind": "audio.interrupted"])
      } else {
        self.stopAll(reason: reason)
      }
    }
    if Thread.isMainThread { stop() }
    else { DispatchQueue.main.async(execute: stop) }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in experiment.event(op, "playback.started") }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in
      experiment.event(op, "playback.progress", fields: ["offset": range.location])
    }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in
      experiment.utterance = nil
      experiment.clear()
      experiment.event(op, "playback.finished")
    }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in experiment.complete(op, kind: "stopped", detail: "playback cancelled") }
  }

  private func withPlayback(_ utterance: AVSpeechUtterance, action: @escaping (VoiceExperiment, Operation) -> Void) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.utterance === utterance, let op = self.operation else { return }
      action(self, op)
    }
  }
}
