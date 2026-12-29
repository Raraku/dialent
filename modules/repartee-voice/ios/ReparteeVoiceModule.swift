import AVFoundation
import ExpoModulesCore
import Speech
import UIKit

public final class ReparteeVoiceModule: Module {
  private var audio: VoiceExperiment?
  private var voicesObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("ReparteeVoice")
    Events("onVoiceEvent", "onSpeechVoicesChanged")

    OnCreate { [weak self] in
      if #available(iOS 17.0, *) {
        self?.voicesObserver = NotificationCenter.default.addObserver(forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
          self?.sendEvent("onSpeechVoicesChanged", [:])
        }
      }
    }

    AsyncFunction("capabilities") { (promise: Promise) in
      self.experiment().readCapabilities(promise)
    }.runOnQueue(.main)

    AsyncFunction("requestPermissions") { (promise: Promise) in
      self.experiment().requestPermissions(promise)
    }.runOnQueue(.main)

    AsyncFunction("requestMicrophone") { (promise: Promise) in
      self.experiment().requestPermissions(promise, requireSpeech: false)
    }.runOnQueue(.main)

    AsyncFunction("startCloudConversationAudio") { (id: String, muted: Bool, duration: Double) in
      try self.experiment().startConversationAudio(id, muted: muted, duration: duration, requireSpeech: false)
    }.runOnQueue(.main)

    AsyncFunction("startCloudCapture") { (id: String, automatic: Bool, conversation: String?, source: String, baseURL: String, credential: String, promise: Promise) in
      do {
        let provider: any TurnTranscription
        if source == "managed" { provider = try self.managedSpeech(baseURL, token: credential) }
        else if source == "personal" { provider = SonioxSpeech(key: credential) }
        else { throw CloudSpeechError("Choose a recognition provider in Settings.") }
        self.experiment().startCapture(id, automaticTurn: automatic, conversationId: conversation, cloud: provider, promise: promise)
      } catch {
        promise.reject("VOICE_UNAVAILABLE", error.localizedDescription)
      }
    }.runOnQueue(.main)

    AsyncFunction("playCloudSpeech") { (id: String, text: String, conversation: String?, source: String, baseURL: String, credential: String, voice: String) in
      let provider: any ReplySynthesis
      if source == "managed" { provider = try self.managedSpeech(baseURL, token: credential) }
      else if source == "personal" { provider = ElevenLabsSpeech(key: credential, voice: voice) }
      else { throw CloudSpeechError("Choose a voice provider in Settings.") }
      try self.experiment().playCloud(id, text: text, conversationId: conversation, provider: provider)
    }.runOnQueue(.main)

    AsyncFunction("startOpenRouterCapture") { (id: String, automatic: Bool, conversation: String?, key: String, model: String, promise: Promise) in
      let provider = OpenRouterSpeech(key: key, model: model)
      self.experiment().startCapture(id, automaticTurn: automatic, conversationId: conversation, cloud: provider, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("playOpenRouterSpeech") { (id: String, text: String, conversation: String?, key: String, model: String, voice: String, format: String) in
      let provider = OpenRouterSpeech(key: key, model: model, voice: voice, format: format)
      try self.experiment().playCloud(id, text: text, conversationId: conversation, provider: provider)
    }.runOnQueue(.main)

    AsyncFunction("startCapture") { (operationId: String, promise: Promise) in
      self.experiment().startCapture(operationId, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("startConversationAudio") { (id: String, muted: Bool, duration: Double) in
      try self.experiment().startConversationAudio(id, muted: muted, duration: duration)
    }.runOnQueue(.main)

    AsyncFunction("stopConversationAudio") { (id: String) in
      self.audio?.stopConversationAudio(id)
    }.runOnQueue(.main)

    AsyncFunction("setConversationMuted") { (id: String, muted: Bool) in
      try self.audio?.setConversationMuted(id, muted: muted)
    }.runOnQueue(.main)

    AsyncFunction("startConversationCapture") { (operationId: String, conversationId: String?, promise: Promise) in
      self.experiment().startCapture(operationId, automaticTurn: true, conversationId: conversationId, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("finishCapture") { (operationId: String) in
      self.audio?.finishCapture(operationId)
    }.runOnQueue(.main)

    AsyncFunction("play") { (operationId: String, text: String, conversationId: String?) in
      try self.experiment().play(operationId, text: text, conversationId: conversationId)
    }.runOnQueue(.main)

    AsyncFunction("preparePhonon") { (operationId: String, promise: Promise) in
      self.experiment().preparePhonon(operationId, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("playComparison") { (operationId: String, text: String, voice: String, lockScreen: Bool) in
      try self.experiment().playComparison(operationId, text: text, voice: voice, lockScreen: lockScreen)
    }.runOnQueue(.main)

    AsyncFunction("releasePhonon") {
      self.audio?.releasePhonon()
    }.runOnQueue(.main)

    AsyncFunction("stop") { (operationId: String) in
      self.audio?.stop(operationId)
    }.runOnQueue(.main)

    AsyncFunction("speechOptions") { (promise: Promise) in
      self.experiment().speechOptions(promise)
    }.runOnQueue(.main)

    AsyncFunction("setSpeechPreferences") { (engine: String, recognitionLocale: String, voiceLocale: String, voiceIdentifier: String, rate: Double, promise: Promise) in
      self.experiment().setSpeechPreferences(engine: engine, recognitionLocale: recognitionLocale, voiceLocale: voiceLocale, voiceIdentifier: voiceIdentifier, rate: rate, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("setPlaybackEngine") { (engine: String, operationId: String, promise: Promise) in
      self.experiment().setPlaybackEngine(engine, id: operationId, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("installRecognitionModel") { (promise: Promise) in
      self.experiment().installRecognitionModel(promise)
    }.runOnQueue(.main)

    AsyncFunction("cancelRecognitionDownload") {
      self.audio?.cancelRecognitionDownload()
    }.runOnQueue(.main)

    AsyncFunction("resetSpeechPreferences") {
      self.audio?.stopAll(reason: "reset")
      UserDefaults.standard.removeObject(forKey: SpeechPreferences.key)
      self.audio?.releasePhonon()
    }.runOnQueue(.main)

    OnDestroy { [weak self] in
      guard let self else { return }
      if let observer = self.voicesObserver {
        NotificationCenter.default.removeObserver(observer)
        self.voicesObserver = nil
      }
      DispatchQueue.main.async {
        self.audio?.stopAll(reason: "closed")
        self.audio = nil
      }
    }
  }

  private func managedSpeech(_ baseURL: String, token: String) throws -> ManagedSpeech {
    guard let url = URL(string: baseURL), url.scheme == "https", url.host != nil,
          url.user == nil, url.password == nil, url.path.isEmpty,
          url.query == nil, url.fragment == nil, !token.isEmpty else {
      throw CloudSpeechError("Open Credits & providers in Settings to connect.")
    }
    return ManagedSpeech(baseURL: url, token: token)
  }

  // Voice state is serialized on the main queue. The tap delivers PCM to the chosen capture.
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
    var allowBackground = false
    init(_ id: String) { self.id = id }
  }

  private var locale: Locale { Locale(identifier: SpeechPreferences.saved.recognitionLocale) }
  private let session = AVAudioSession.sharedInstance()
  private let synthesizer = AVSpeechSynthesizer()
  private let emit: ([String: Any?]) -> Void
  private var operation: Operation?
  private var input: SpeechAudioInput?
  private var recognizer: SFSpeechRecognizer?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var utterance: AVSpeechUtterance?
  private var deadline: DispatchWorkItem?
  private var ownsSession = false
  private var conversationId: String?
  private var conversationDeadline: DispatchWorkItem?
  private var enabledProximity = false
  private var draining = false
  private var requestingPermissions = false
  private var lastPartial = ""
  private let standardInput = StandardSpeechInput()
  private var standardGeneration = 0
  private var standardTurn = StandardSpeechTurn()
  private var turnDetection: SpeechTurnDetection?
  private var captureReady = false
  private var advanced: LocalSpeechCapture?
  private var cloudRecording: SpeechTurnRecording?
  private var cloudRecognition: (any TurnTranscription)?
  private var cloudTask: Task<Void, Never>?
  private var cloudPlayer: AVAudioPlayer?
  private var cloudPlaybackDelegate: CloudPlaybackDelegate?
  private var cloudProgress: Timer?
  private var installing: Task<Void, Never>?
  private var downloadProgress: Progress?
  private var phonon: Any?
  private var phononLoad: Any?
  private var phononPreparation: Task<Void, Never>?
  private var phononWarmup: Task<Void, Never>?
  private var playbackPreparation: Task<Void, Never>?
  private var pcmPlayback: PCMVoicePlayback?
  private var comparisonCountdown: (() -> Void)?
  private var comparisonBackgroundTask = UIBackgroundTaskIdentifier.invalid

  init(emit: @escaping ([String: Any?]) -> Void) {
    self.emit = emit
    super.init()
    synthesizer.delegate = self
    synthesizer.usesApplicationAudioSession = true
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(backgrounded), name: UIApplication.willResignActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(proximityChanged), name: UIDevice.proximityStateDidChangeNotification, object: nil)
    center.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: session)
    center.addObserver(self, selector: #selector(routeChanged(_:)), name: AVAudioSession.routeChangeNotification, object: session)
    center.addObserver(self, selector: #selector(audioReset), name: AVAudioSession.mediaServicesWereResetNotification, object: session)
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    // Releasing the engine and cancelling the task also covers a JS runtime teardown.
    deadline?.cancel()
    conversationDeadline?.cancel()
    input?.stop()
    task?.cancel()
    advanced?.cancel()
    cloudTask?.cancel()
    cloudPlayer?.stop()
    cloudProgress?.invalidate()
    installing?.cancel()
    phononPreparation?.cancel()
    phononWarmup?.cancel()
    playbackPreparation?.cancel()
    pcmPlayback?.stop()
    synthesizer.stopSpeaking(at: .immediate)
    if ownsSession { try? session.setActive(false, options: [.notifyOthersOnDeactivation]) }
  }

  func readCapabilities(_ promise: Promise) {
    Task { @MainActor in promise.resolve(await capabilities()) }
  }

  func capabilities() async -> [String: Any] {
    let preferences = SpeechPreferences.saved
    let support = await AppleRecognitionSupport.read(preferences)
    #if targetEnvironment(simulator)
      let simulator = true
    #else
      let simulator = false
    #endif
    return [
      "locale": preferences.recognitionLocale,
      "localRecognition": support.effectiveEngine != "unavailable",
      "recognizerAvailable": support.effectiveEngine == "advanced" || (support.effectiveEngine == "standard" && support.standardAvailable),
      "speechPermission": speechPermission,
      "microphonePermission": microphonePermission,
      "playbackAvailable": preferences.effectivePlaybackEngine == .phonon || preferences.selectedVoice != nil,
      "playbackEngine": preferences.effectivePlaybackEngine.rawValue,
      "recognitionEngine": support.effectiveEngine,
      "recognitionNeedsDownload": preferences.engine == "advanced" && support.advancedLocale != nil && !support.advancedInstalled,
      "simulator": simulator,
      "comparison": [
        "martha": (VoiceComparison.marthaVoice?.name as Any?) ?? NSNull(),
        "phonon": PhononVoice.modelURL == nil ? "unavailable" : phonon == nil ? "unprepared" : "ready"
      ]
    ]
  }

  func speechOptions(_ promise: Promise) {
    Task { @MainActor in
      let preferences = SpeechPreferences.saved
      let support = await AppleRecognitionSupport.read(preferences)
      var locales = SFSpeechRecognizer.supportedLocales()
      if #available(iOS 26.0, *), SpeechTranscriber.isAvailable {
        locales.formUnion(await SpeechTranscriber.supportedLocales)
      }
      let names = Locale.current
      let identifiers = Set(locales.map { $0.identifier.replacingOccurrences(of: "_", with: "-") })
      let choices = identifiers.map { id in
        return ["id": id, "name": names.localizedString(forIdentifier: id) ?? id]
      }.sorted { $0["name"]! < $1["name"]! }
      let voices: [[String: Any]] = SpeechPreferences.voices.map { voice in
        ["id": voice.identifier, "name": voice.name, "language": voice.language,
         "languageName": names.localizedString(forIdentifier: voice.language) ?? voice.language,
         "quality": voice.quality == .premium ? "premium" : voice.quality == .enhanced ? "enhanced" : "standard"]
      }
      promise.resolve([
        "preferences": preferences.dictionary, "recognition": support.dictionary,
        "recognitionLocales": choices, "voices": voices,
        "selectedVoiceIdentifier": preferences.selectedVoice?.identifier ?? "",
        "phononAvailable": PhononVoice.modelURL != nil,
        "downloading": installing != nil,
        "downloadProgress": downloadProgress?.fractionCompleted ?? 0
      ])
    }
  }

  func setSpeechPreferences(engine: String, recognitionLocale: String, voiceLocale: String, voiceIdentifier: String, rate: Double, promise: Promise) {
    do {
      try requireIdle()
      let saved = SpeechPreferences.saved
      guard ["automatic", "advanced", "standard"].contains(engine), (0.75...1.25).contains(rate),
            !recognitionLocale.isEmpty, recognitionLocale.count <= 100,
            !voiceLocale.isEmpty, voiceLocale.count <= 100,
            voiceIdentifier.isEmpty || (voiceIdentifier == saved.voiceIdentifier && voiceLocale == saved.voiceLocale) ||
              SpeechPreferences.voices.contains(where: { $0.identifier == voiceIdentifier && SpeechPreferences.sameLocale($0.language, voiceLocale) }) else {
        throw failure("Choose an available language, voice, and speaking rate.")
      }
      try SpeechPreferences(engine: engine, recognitionLocale: recognitionLocale, voiceLocale: voiceLocale,
                            voiceIdentifier: voiceIdentifier, rate: rate,
                            playbackEngine: saved.playbackEngine).save()
      promise.resolve(nil)
    } catch { promise.reject("VOICE_SETTINGS", (error as? Exception)?.reason ?? error.localizedDescription) }
  }

  func installRecognitionModel(_ promise: Promise) {
    do { try requireIdle() }
    catch { promise.reject("VOICE_BUSY", (error as? Exception)?.reason ?? error.localizedDescription); return }
    let preferences = SpeechPreferences.saved
    installing = Task { @MainActor in
      defer { installing = nil; downloadProgress = nil }
      do {
        guard #available(iOS 26.0, *), SpeechTranscriber.isAvailable,
              let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: preferences.recognitionLocale)) else {
          throw failure("Advanced recognition is not supported for this device and language.")
        }
        let module = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
        for reserved in await AssetInventory.reservedLocales where !SpeechPreferences.sameLocale(reserved.identifier, locale.identifier) {
          await AssetInventory.release(reservedLocale: reserved)
        }
        try Task.checkCancellation()
        if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
          downloadProgress = request.progress
          try await request.downloadAndInstall()
        }
        try Task.checkCancellation()
        promise.resolve(nil)
      } catch {
        promise.reject("VOICE_MODEL", Task.isCancelled ? "Model download cancelled." : "The Apple recognition model could not be downloaded. Check your connection and available storage, then try again.")
      }
    }
  }

  func cancelRecognitionDownload() {
    installing?.cancel()
    downloadProgress?.cancel()
  }

  func requestPermissions(_ promise: Promise, requireSpeech: Bool = true) {
    guard UIApplication.shared.applicationState == .active, conversationId == nil,
          operation == nil, installing == nil, !requestingPermissions else {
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
      self.readCapabilities(promise)
    }
    let requestSpeech = { (granted: Bool) in
      DispatchQueue.main.async {
        guard requireSpeech, granted, self.speechPermission == "undetermined" else { finish(); return }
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

  func startConversationAudio(_ id: String, muted: Bool, duration: Double, requireSpeech: Bool = true) throws {
    try requireIdle()
    guard microphonePermission == "granted", !requireSpeech || speechPermission == "granted",
          duration.isFinite, duration > 0 else {
      throw failure("A conversation requires microphone access and time remaining.")
    }
    conversationId = id
    do {
      try activateSession(.playAndRecord, options: [.defaultToSpeaker, .allowBluetoothHFP])
      if !muted { _ = try startInput() }
    } catch {
      clearConversation()
      throw failure("Could not start conversation audio. Check your audio route.")
    }
    let device = UIDevice.current
    if !device.isProximityMonitoringEnabled {
      device.isProximityMonitoringEnabled = true
      enabledProximity = device.isProximityMonitoringEnabled
    }
    proximityChanged()
    let deadline = DispatchWorkItem { [weak self] in
      guard let self, self.conversationId == id else { return }
      self.stopOnMain(reason: "conversation time limit", notifyWhileIdle: true)
    }
    conversationDeadline = deadline
    // Give the app time to finish its bounded final-turn drain at the normal limit.
    DispatchQueue.main.asyncAfter(deadline: .now() + min(duration, 1200) + 2, execute: deadline)
    #if canImport(PhononCore)
    if #available(iOS 18.0, *), SpeechPreferences.saved.effectivePlaybackEngine == .phonon, phonon == nil {
      phononWarmup = Task { @MainActor [weak self] in _ = try? await self?.loadPhonon() }
    }
    #endif
  }

  func stopConversationAudio(_ id: String) {
    if conversationId == id { stopAll(reason: "conversation ended") }
  }

  func setConversationMuted(_ id: String, muted: Bool) throws {
    guard conversationId == id else { return }
    if muted {
      input?.stop()
      input = nil
    } else if input == nil {
      _ = try startInput()
    }
  }

  func startCapture(_ id: String, automaticTurn: Bool = false, conversationId: String? = nil, cloud: (any TurnTranscription)? = nil, promise: Promise) {
    do {
      try requireIdle(conversation: conversationId)
      guard microphonePermission == "granted", cloud != nil || speechPermission == "granted" else {
        throw failure("Allow microphone and speech recognition access first.")
      }
    } catch { promise.reject("VOICE_UNAVAILABLE", (error as? Exception)?.reason ?? error.localizedDescription); return }
    let op = Operation(id)
    operation = op
    turnDetection = automaticTurn ? SpeechTurnDetection(audioOnly: cloud != nil) : nil
    let receiveAdvanced: (String, Bool, String?) -> Void = { [weak self, weak op] text, final, error in
      guard let self, let op, self.operation === op else { return }
      if let error { self.complete(op, kind: "error", detail: error) }
      else if final { self.clear(); self.event(op, "capture.final", fields: ["text": text]) }
      else {
        self.turnDetection?.receiveText(text, at: ProcessInfo.processInfo.systemUptime)
        self.event(op, "capture.partial", fields: ["text": text])
      }
    }
    Task { @MainActor [self, op] in
      do {
        let preferences = SpeechPreferences.saved
        let support = cloud == nil ? await AppleRecognitionSupport.read(preferences) : nil
        guard operation === op, canUseAudio(conversationId) else { throw CancellationError() }
        if conversationId == nil { try activateSession(.record, mode: .measurement) }
        let input: SpeechAudioInput
        if let existing = self.input { input = existing }
        else if conversationId == nil { input = try startInput() }
        else { throw failure("The conversation microphone is muted.") }
        if let cloud {
          let recording = try SpeechTurnRecording(format: input.format)
          cloudRecording = recording
          cloudRecognition = cloud
          input.receive { [weak self, weak op] buffer, _ in
            recording.append(buffer)
            if automaticTurn, let level = SpeechAudioLevel.decibels(buffer) {
              let time = ProcessInfo.processInfo.systemUptime
              DispatchQueue.main.async { [weak self, weak op] in
                guard let self, let op else { return }
                self.receiveLevel(level, at: time, op: op)
              }
            }
          }
        } else if #available(iOS 26.0, *), support?.effectiveEngine == "advanced", let locale = support?.advancedLocale {
          try await AssetInventory.reserve(locale: locale)
          guard operation === op else { throw CancellationError() }
          let activity: ((Double, TimeInterval) -> Void)? = automaticTurn ? { [weak self, weak op] level, time in
            guard let self, let op else { return }
            self.receiveLevel(level, at: time, op: op)
          } : nil
          let capture = AdvancedSpeechCapture(locale: locale, activity: activity, update: receiveAdvanced)
          advanced = capture
          let receiver = try await capture.start(sourceFormat: input.format)
          guard operation === op else { throw CancellationError() }
          input.receive(receiver)
        } else if support?.effectiveEngine == "standard" {
          try startStandardCapture(op, input: input)
        } else {
          throw failure(preferences.engine == "advanced" ? "Download the Apple model in Recognition settings before using Advanced recognition." : "On-device recognition is unavailable for the selected language. Choose another language in Recognition settings.")
        }
        guard operation === op else { throw CancellationError() }
        captureReady = true
        event(op, "capture.started")
        after(45, op: op) { experiment in
          if conversationId != nil, let detection = experiment.turnDetection,
             !(detection.audioOnly ? detection.heardSpeech : detection.hasWords) {
            experiment.clear()
            experiment.event(op, "capture.silence")
          } else {
            experiment.finishCapture(id)
          }
        }
        promise.resolve(nil)
      } catch {
        if operation === op { clear() }
        promise.reject("VOICE_UNAVAILABLE", error is CancellationError ? "Recognition cancelled." : ((error as? Exception)?.reason ?? error.localizedDescription))
      }
    }
  }

  private func startStandardCapture(_ op: Operation, input: SpeechAudioInput) throws {
    guard let recognizer = SFSpeechRecognizer(locale: locale),
          recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else {
      throw failure("On-device recognition is unavailable for the selected language. The microphone stayed off.")
    }
    self.recognizer = recognizer
    startStandardTask(op)
    input.receive(standardAudioTap(op))
  }

  private func startStandardTask(_ op: Operation) {
    guard let recognizer else { return }
    standardGeneration += 1
    let generation = standardGeneration
    task?.cancel()
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = true
    request.taskHint = .dictation
    self.request = request
    task = recognizer.recognitionTask(with: request) { [weak self, weak op] result, error in
      DispatchQueue.main.async {
        guard let self, let op, self.operation === op, self.standardGeneration == generation else { return }
        self.received(result, error: error, op: op)
      }
    }
    standardInput.replace(request)
  }

  private func standardAudioTap(_ op: Operation) -> AVAudioNodeTapBlock {
    let sink = standardInput
    let detect = turnDetection != nil
    return { [weak self, weak op] buffer, _ in
      sink.append(buffer)
      if detect, let level = SpeechAudioLevel.decibels(buffer) {
        let time = ProcessInfo.processInfo.systemUptime
        DispatchQueue.main.async { [weak self, weak op] in
          guard let self, let op else { return }
          self.receiveLevel(level, at: time, op: op)
        }
      }
    }
  }

  private func receiveLevel(_ level: Double, at time: TimeInterval, op: Operation) {
    guard operation === op, captureReady, !draining, turnDetection != nil else { return }
    let ready = turnDetection!.receiveLevel(level, at: time)
    if turnDetection!.audible { standardTurn.heardAudio() }
    // Do not hand off from a delayed audio callback while newer speech may be queued.
    if ready, ProcessInfo.processInfo.systemUptime - time < 0.25 { finishCapture(op.id) }
  }

  func finishCapture(_ id: String) {
    guard let op = operation, op.id == id, !draining,
          request != nil || advanced != nil || cloudRecording != nil else { return }
    let speech = turnDetection?.heardSpeech
    draining = true
    turnDetection = nil
    event(op, "capture.draining")
    if let provider = cloudRecognition, let recording = cloudRecording {
      releaseInput()
      cloudRecording = nil
      cloudRecognition = nil
      if speech == false || recording.isEmpty {
        clear()
        event(op, "capture.silence")
        return
      }
      finishCloudCapture(op, recording: recording, provider: provider)
      return
    }
    if advanced == nil, standardTurn.canFinishCommitted {
      let text = standardTurn.text
      clear()
      event(op, "capture.final", fields: ["text": text])
      return
    }
    releaseInput()
    if let advanced { advanced.finish() }
    else { request?.endAudio() }
    after(3, op: op) { experiment in
      experiment.complete(op, kind: "error", detail: "No final speech result arrived. Try another short turn.")
    }
  }

  private func finishCloudCapture(_ op: Operation, recording: SpeechTurnRecording, provider: any TurnTranscription) {
    after(60, op: op) { experiment in
      experiment.complete(op, kind: "error", detail: "Recognition timed out. Try another short turn.")
    }
    cloudTask = Task { @MainActor [weak self, weak op] in
      do {
        let text = try await provider.transcribe(recording.wave())
        guard let self, let op, self.operation === op else { return }
        let transcript = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(4000))
        self.clear()
        if transcript.isEmpty { self.event(op, "capture.silence") }
        else { self.event(op, "capture.final", fields: ["text": transcript]) }
      } catch {
        guard let self, let op, self.operation === op else { return }
        let failure = error as? CloudSpeechError
        self.complete(op, kind: "error", detail: failure?.message ?? "Cloud recognition failed. Try another short turn.", code: failure?.code)
      }
    }
  }

  func playCloud(_ id: String, text: String, conversationId: String?, provider: any ReplySynthesis) throws {
    try requireIdle(conversation: conversationId)
    guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
      throw failure("A nonempty reply is needed for playback.")
    }
    let op = Operation(id)
    operation = op
    after(65, op: op) { experiment in
      experiment.complete(op, kind: "error", detail: "The voice service timed out. Try again.")
    }
    cloudTask = Task { @MainActor [weak self, weak op] in
      do {
        let data = try await provider.synthesize(text)
        guard let self, let op, self.operation === op else { return }
        if conversationId == nil {
          try self.activateSession(.playback, mode: .spokenAudio, options: [.duckOthers])
        }
        let player = try AVAudioPlayer(data: data)
        let delegate = CloudPlaybackDelegate { [weak self] player, success in
          self?.finishCloudPlayback(player, success: success)
        }
        player.delegate = delegate
        self.cloudPlaybackDelegate = delegate
        self.cloudPlayer = player
        guard player.play() else { throw CloudSpeechError("Cloud audio could not be played.") }
        self.deadline?.cancel()
        self.event(op, "playback.started")
        self.cloudProgress = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self, weak player] _ in
          guard let self, let op = self.operation, let player, self.cloudPlayer === player,
                player.duration > 0 else { return }
          let fraction = min(1, max(0, player.currentTime / player.duration))
          self.event(op, "playback.progress", fields: ["offset": Int(Double(text.utf16.count) * fraction)])
        }
      } catch {
        guard let self, let op, self.operation === op else { return }
        let failure = error as? CloudSpeechError
        self.complete(op, kind: "error", detail: failure?.message ?? "Cloud playback failed. Try again.", code: failure?.code)
      }
    }
  }

  private func finishCloudPlayback(_ player: AVAudioPlayer, success: Bool) {
    guard cloudPlayer === player, let op = operation else { return }
    if success {
      clear()
      event(op, "playback.finished")
    } else {
      complete(op, kind: "error", detail: "Cloud playback stopped before the reply finished.")
    }
  }

  private func received(_ result: SFSpeechRecognitionResult?, error: Error?, op: Operation) {
    if let result {
      if result.isFinal, result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
         !standardTurn.canFinishCommitted {
        complete(op, kind: "error", detail: "No final words were recognized. Try another spoken turn.")
        return
      }
      standardTurn.receive(result.bestTranscription.formattedString, final: result.isFinal)
      let text = standardTurn.text
      turnDetection?.receiveText(text, at: ProcessInfo.processInfo.systemUptime)
      if result.isFinal, turnDetection != nil, !draining {
        if !text.isEmpty { event(op, "capture.partial", fields: ["text": text]) }
        startStandardTask(op)
        return
      }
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

  func play(_ id: String, text: String, conversationId: String?) throws {
    try requireIdle(conversation: conversationId)
    let preferences = SpeechPreferences.saved
    let usePhonon = preferences.effectivePlaybackEngine == .phonon
    let appleVoice = usePhonon ? nil : preferences.selectedVoice
    guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, usePhonon || appleVoice != nil else {
      throw failure("An installed playback voice and a nonempty reply are needed.")
    }
    let op = Operation(id)
    operation = op
    do {
      if conversationId == nil { try activateSession(.playback, mode: .spokenAudio, options: [.duckOthers]) }
    } catch {
      clear()
      throw failure("Could not start playback. Check your audio output and try again.")
    }
    watchPlayback(op)
    if let appleVoice {
      let utterance = AVSpeechUtterance(string: text)
      utterance.voice = appleVoice
      utterance.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * Float(preferences.rate)))
      self.utterance = utterance
      synthesizer.speak(utterance)
      return
    }
    #if canImport(PhononCore)
    if #available(iOS 18.0, *) {
      playPhonon(text, rate: Float(preferences.rate), op: op)
      return
    }
    #endif
    clear()
    throw failure("Phonon is unavailable in this build.")
  }

  func setPlaybackEngine(_ engine: String, id: String, promise: Promise) {
    do {
      try requireIdle()
      guard let engine = SpeechPlaybackEngine(rawValue: engine) else {
        throw failure("Choose an available voice engine.")
      }
      if engine == .phonon {
        preparePhonon(id, select: true, promise: promise)
      } else {
        try savePlaybackEngine(engine)
        releasePhonon()
        promise.resolve(nil)
      }
    } catch { promise.reject("VOICE_SETTINGS", (error as? Exception)?.reason ?? error.localizedDescription) }
  }

  private func savePlaybackEngine(_ engine: SpeechPlaybackEngine) throws {
    var preferences = SpeechPreferences.saved
    preferences.playbackEngine = engine
    try preferences.save()
  }

  func preparePhonon(_ id: String, select: Bool = false, promise: Promise) {
    #if canImport(PhononCore)
    if #available(iOS 18.0, *), PhononVoice.modelURL != nil {
      do {
        try requireIdle()
        guard phononPreparation == nil else { throw failure("Wait for Phonon to finish preparing.") }
      } catch {
        promise.reject("VOICE_UNAVAILABLE", (error as? Exception)?.reason ?? error.localizedDescription)
        return
      }
      let op = Operation(id)
      operation = op
      phononPreparation = Task { @MainActor [self] in
        defer { phononPreparation = nil }
        do {
          _ = try await loadPhonon()
          guard operation === op, !Task.isCancelled else { throw CancellationError() }
          if select { try savePlaybackEngine(.phonon) }
          operation = nil
          promise.resolve(nil)
        } catch {
          if operation === op { operation = nil }
          promise.reject("VOICE_UNAVAILABLE", error.localizedDescription)
        }
      }
      return
    }
    #endif
    promise.reject("VOICE_UNAVAILABLE", "Phonon requires an iPhone build with the model and iOS 18 or later.")
  }

  func releasePhonon() {
    if operation == nil, SpeechPreferences.saved.effectivePlaybackEngine != .phonon { phonon = nil }
  }

  #if canImport(PhononCore)
  @MainActor @available(iOS 18.0, *)
  private func loadPhonon() async throws -> Phonon {
    if let model = phonon as? Phonon { return model }
    if let pending = phononLoad as? Task<Phonon, Error> {
      let model = try await pending.value
      try Task.checkCancellation()
      phonon = model
      return model
    }
    guard let source = PhononVoice.modelURL else { throw failure("The Phonon model is unavailable.") }
    let pending = Task { try await PhononVoice.load(from: source) }
    phononLoad = pending
    defer { phononLoad = nil }
    let model = try await pending.value
    try Task.checkCancellation()
    phonon = model
    return model
  }

  @available(iOS 18.0, *)
  private func playPhonon(_ text: String, rate: Float, op: Operation) {
    playbackPreparation = Task { @MainActor [weak self, weak op] in
      guard let self, let op else { return }
      do {
        let model = try await loadPhonon()
        guard operation === op, !Task.isCancelled else { return }
        playbackPreparation = nil
        let playback = PCMVoicePlayback(rate: rate, progress: { [weak self, weak op] offset in
          guard let self, let op, operation === op else { return }
          watchPlayback(op)
          event(op, "playback.progress", fields: ["offset": offset])
        }) { [weak self, weak op] _ in
          guard let self, let op, operation === op else { return }
          watchPlayback(op)
          event(op, "playback.started")
        } finished: { [weak self, weak op] error in
          guard let self, let op, operation === op else { return }
          finishPCMPlayback(op, error: error)
        }
        pcmPlayback = playback
        playback.speakPhonon(text, model: model)
      } catch {
        guard operation === op, !Task.isCancelled else { return }
        complete(op, kind: "error", detail: "Phonon could not load. Try again or choose Apple in Voice settings.")
      }
    }
  }
  #endif

  private func finishPCMPlayback(_ op: Operation, error: String?) {
    if let error { complete(op, kind: "error", detail: error) }
    else {
      clear()
      event(op, "playback.finished")
    }
  }

  func playComparison(_ id: String, text: String, voice: String, lockScreen: Bool) throws {
    try requireIdle()
    guard let choice = VoiceComparison(rawValue: voice), !text.isEmpty, text.utf16.count <= 1_200 else {
      throw failure("Choose a comparison voice and a short sample.")
    }
    let speak: (PCMVoicePlayback) -> Void
    switch choice {
    case .martha:
      guard let installed = VoiceComparison.marthaVoice else {
        throw failure("Download Martha (Enhanced) in iPhone Settings before running the comparison.")
      }
      speak = { $0.speakApple(text, voice: installed) }
    case .phonon:
      #if canImport(PhononCore)
      guard #available(iOS 18.0, *), let model = phonon as? Phonon else { throw failure("Prepare Phonon first.") }
      speak = { $0.speakPhonon(text, model: model) }
      #else
      throw failure("This build has no Phonon model.")
      #endif
    }
    let op = Operation(id)
    op.allowBackground = lockScreen
    operation = op
    do {
      try activateSession(.playback, mode: .spokenAudio, options: [.duckOthers])
    } catch {
      clear()
      throw failure("Could not start comparison playback. Check your audio output and try again.")
    }
    let start: () -> Void = { [weak self, weak op] in
      guard let self, let op, operation === op else { return }
      let requestedInBackground = UIApplication.shared.applicationState == .background
      if lockScreen && !requestedInBackground {
        complete(op, kind: "error", detail: "Lock the iPhone during the countdown and try again.")
        return
      }
      let playback = PCMVoicePlayback { [weak self, weak op] milliseconds in
        guard let self, let op, operation === op else { return }
        endComparisonBackgroundTask()
        let renderedInBackground = UIApplication.shared.applicationState == .background
        let measurement: [String: Any] = [
          "elapsedMs": milliseconds,
          "requestedInBackground": requestedInBackground,
          "renderedInBackground": renderedInBackground
        ]
        event(op, "playback.started", fields: ["comparison": measurement])
        NSLog("Dialent Voice Lab %@ first rendered audio %.1f ms (background request: %@, render: %@)",
              voice, milliseconds, String(requestedInBackground), String(renderedInBackground))
      } finished: { [weak self, weak op] error in
        guard let self, let op, operation === op else { return }
        finishPCMPlayback(op, error: error)
      }
      pcmPlayback = playback
      after(45, op: op) { $0.complete(op, kind: "error", detail: "The comparison did not finish in time.") }
      speak(playback)
    }
    if lockScreen {
      comparisonBackgroundTask = UIApplication.shared.beginBackgroundTask(withName: "Voice Lab playback transition") { [weak self] in
        guard let self, self.operation === op else { return }
        // The real countdown and sample use the background audio session. This task
        // only covers the handoff between them, including the brief time before PCM.
        self.endComparisonBackgroundTask()
      }
      comparisonCountdown = start
      let countdown = AVSpeechUtterance(string: "Lock your iPhone now. Five. Four. Three. Two. One.")
      countdown.voice = AVSpeechSynthesisVoice(language: "en-GB")
      utterance = countdown
      after(20, op: op) { $0.complete(op, kind: "error", detail: "The lock-screen countdown did not finish.") }
      synthesizer.speak(countdown)
    } else { start() }
  }

  private func endComparisonBackgroundTask() {
    guard comparisonBackgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(comparisonBackgroundTask)
    comparisonBackgroundTask = .invalid
  }

  // Detect a stalled synthesizer without cutting off a longer reply that is still speaking.
  private func watchPlayback(_ op: Operation) {
    after(90, op: op) { experiment in
      experiment.complete(op, kind: "error", detail: "Playback stopped making progress. Check your audio output and try again.")
    }
  }

  func stop(_ id: String) {
    guard let op = operation, op.id == id else { return }
    complete(op, kind: "stopped", detail: "user")
  }

  func stopAll(reason: String) {
    cancelRecognitionDownload()
    let op = operation
    clear()
    clearConversation()
    if let op { event(op, "stopped", fields: ["detail": reason]) }
  }

  private func canUseAudio(_ conversation: String?) -> Bool {
    guard conversationId == conversation else { return false }
    return conversation != nil || UIApplication.shared.applicationState == .active
  }

  private func requireIdle(conversation: String? = nil) throws {
    guard canUseAudio(conversation) else {
      throw failure("Keep Dialent in the foreground while testing voice.")
    }
    guard operation == nil, installing == nil, !requestingPermissions else {
      throw failure("Stop the current voice test before starting another.")
    }
  }

  private func activateSession(_ category: AVAudioSession.Category, mode: AVAudioSession.Mode = .default, options: AVAudioSession.CategoryOptions = []) throws {
    try session.setCategory(category, mode: mode, options: options)
    try session.setActive(true)
    ownsSession = true
  }

  private func startInput() throws -> SpeechAudioInput {
    guard session.isInputAvailable else { throw failure("There is no available microphone input.") }
    let input = SpeechAudioInput()
    do { try input.start() }
    catch { input.stop(); throw error }
    self.input = input
    return input
  }

  private func clearConversation() {
    guard conversationId != nil else { return }
    conversationId = nil
    conversationDeadline?.cancel()
    conversationDeadline = nil
    phononWarmup?.cancel()
    phononWarmup = nil
    if enabledProximity {
      enabledProximity = false
      UIDevice.current.isProximityMonitoringEnabled = false
    }
    releaseInput()
    deactivateSession()
  }

  private func failure(_ description: String) -> Exception {
    Exception(name: "VoiceExperimentError", description: description, code: "VOICE_UNAVAILABLE")
  }

  private func complete(_ op: Operation, kind: String, detail: String, code: String? = nil) {
    clear()
    var fields = ["detail": detail]
    fields["code"] = code
    event(op, kind, fields: fields)
  }

  private func clear() {
    operation = nil
    deadline?.cancel()
    deadline = nil
    turnDetection = nil
    captureReady = false
    standardInput.replace(nil)
    standardGeneration += 1
    standardTurn = StandardSpeechTurn()
    releaseInput()
    if !draining { request?.endAudio() }
    task?.cancel()
    task = nil
    request = nil
    recognizer = nil
    advanced?.cancel()
    advanced = nil
    cloudRecording = nil
    cloudRecognition = nil
    cloudTask?.cancel()
    cloudTask = nil
    cloudProgress?.invalidate()
    cloudProgress = nil
    cloudPlayer?.stop()
    cloudPlayer = nil
    cloudPlaybackDelegate = nil
    draining = false
    lastPartial = ""
    phononPreparation?.cancel()
    playbackPreparation?.cancel()
    playbackPreparation = nil
    pcmPlayback?.stop()
    pcmPlayback = nil
    comparisonCountdown = nil
    endComparisonBackgroundTask()
    if utterance != nil {
      utterance = nil
      synthesizer.stopSpeaking(at: .immediate)
    }
    if conversationId == nil { deactivateSession() }
  }

  private func deactivateSession() {
    if ownsSession {
      ownsSession = false
      try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    }
  }

  private func releaseInput() {
    input?.receive(nil)
    if conversationId == nil {
      input?.stop()
      input = nil
    }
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

  @objc private func backgrounded() {
    if conversationId == nil && operation?.allowBackground != true { stopOnMain(reason: "background") }
  }

  @objc private func proximityChanged() {
    guard let conversationId else { return }
    emit(["kind": "conversation.proximity", "conversationId": conversationId, "covered": UIDevice.current.proximityState])
  }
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
      let wasIdle = self.operation == nil
      self.stopAll(reason: reason)
      // Practice can be waiting for inference between native audio operations.
      if notifyWhileIdle && wasIdle { self.emit(["kind": "audio.interrupted"]) }
    }
    if Thread.isMainThread { stop() }
    else { DispatchQueue.main.async(execute: stop) }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in
      guard experiment.comparisonCountdown == nil else { return }
      experiment.watchPlayback(op)
      experiment.event(op, "playback.started")
    }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in
      guard experiment.comparisonCountdown == nil else { return }
      experiment.watchPlayback(op)
      experiment.event(op, "playback.progress", fields: ["offset": range.location])
    }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    withPlayback(utterance) { experiment, op in
      experiment.utterance = nil
      if let start = experiment.comparisonCountdown {
        experiment.comparisonCountdown = nil
        start()
        return
      }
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

private final class CloudPlaybackDelegate: NSObject, AVAudioPlayerDelegate {
  private let completion: (AVAudioPlayer, Bool) -> Void

  init(_ completion: @escaping (AVAudioPlayer, Bool) -> Void) {
    self.completion = completion
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully success: Bool) {
    completion(player, success)
  }

  func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
    completion(player, false)
  }
}
