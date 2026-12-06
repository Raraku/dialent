import Foundation

/// Per-capture endpointing. Apple recognition uses partial text and audio.
/// Cloud recognition uses sustained audio because it returns text after a turn ends.
struct SpeechTurnDetection {
  static let silenceDuration = 1.5
  private var noiseFloor: Double?
  private var lastActivity: TimeInterval?
  private var lastText = ""
  private var speechStart: TimeInterval?
  private(set) var heardSpeech = false
  var audioOnly: Bool

  init(audioOnly: Bool = false) { self.audioOnly = audioOnly }
  private(set) var audible = false
  var hasWords: Bool { !lastText.isEmpty }

  mutating func receiveText(_ text: String, at time: TimeInterval) {
    let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty, text != lastText else { return }
    lastText = text
    // Recognition may lag audio. Give a newly recognized phrase the full pause.
    lastActivity = max(lastActivity ?? time, time)
  }

  mutating func receiveLevel(_ decibels: Double, at time: TimeInterval) -> Bool {
    guard decibels.isFinite, time.isFinite else { return false }
    let level = min(0, max(-100, decibels))
    let floor = noiseFloor ?? min(-40, level)
    let threshold = min(-30, max(-50, floor + 10))
    audible = level > threshold
    if audible { lastActivity = max(lastActivity ?? time, time) }
    else { noiseFloor = 0.95 * floor + 0.05 * min(-40, level) }
    if noiseFloor == nil { noiseFloor = floor }
    if audioOnly && audible {
      speechStart = speechStart ?? time
      if let speechStart, time - speechStart >= 0.18 { heardSpeech = true }
    } else {
      speechStart = nil
    }
    guard (audioOnly ? heardSpeech : hasWords), let lastActivity else { return false }
    return !audible && time - lastActivity >= Self.silenceDuration
  }
}

/// Standard recognition can finalize a phrase before our pause has elapsed.
/// Keep that phrase while a new recognition task captures the rest of the turn.
struct StandardSpeechTurn {
  private var committed = ""
  private var partial = ""
  private(set) var audioSinceFinal = false

  var text: String { join(committed, partial) }
  var canFinishCommitted: Bool { !committed.isEmpty && partial.isEmpty && !audioSinceFinal }

  mutating func heardAudio() { audioSinceFinal = true }
  mutating func receive(_ text: String, final: Bool) {
    partial = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if final {
      committed = join(committed, partial)
      partial = ""
      audioSinceFinal = false
    }
  }

  private func join(_ lhs: String, _ rhs: String) -> String {
    String([lhs, rhs].filter { !$0.isEmpty }.joined(separator: " ").prefix(4000))
  }
}
