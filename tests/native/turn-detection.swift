import Foundation

@main
enum TurnDetectionChecks {
  static func check(_ condition: @autoclosure () -> Bool, _ message: String) {
    precondition(condition(), message)
  }

  static func main() {
    var detector = SpeechTurnDetection()
    for time in 0...45 {
      check(!detector.receiveLevel(-80, at: Double(time)), "Initial silence must not send a turn")
    }
    detector = SpeechTurnDetection()
    check(!detector.receiveLevel(-25, at: 0), "Sound without recognized words must not send")
    check(!detector.receiveLevel(-80, at: 10), "Noise followed by silence must not send")

    detector = SpeechTurnDetection()
    _ = detector.receiveLevel(-70, at: 0)
    _ = detector.receiveLevel(-25, at: 1)
    detector.receiveText("Here is my thought", at: 1)
    check(!detector.receiveLevel(-70, at: 2.49), "Wait for the whole silence window")
    check(detector.receiveLevel(-70, at: 2.5), "Finish after 1.5 seconds of silence")

    detector = SpeechTurnDetection()
    detector.receiveText("One thought", at: 1)
    _ = detector.receiveLevel(-70, at: 1.1)
    check(!detector.receiveLevel(-25, at: 2.49), "Continuing speech must cancel the pending handoff")
    detector.receiveText("One thought and another", at: 2.5)
    check(!detector.receiveLevel(-70, at: 3.99), "Continuing speech gets a fresh pause window")
    check(detector.receiveLevel(-70, at: 4), "The combined turn can now finish")

    detector = SpeechTurnDetection()
    detector.receiveText("A phrase", at: 1)
    detector.receiveText("A phrase", at: 2)
    check(detector.receiveLevel(-70, at: 2.5), "Duplicate partials must not keep the microphone open")

    detector = SpeechTurnDetection()
    for step in 0...10 { _ = detector.receiveLevel(-42, at: Double(step) / 10) }
    detector.receiveText("An answer", at: 1)
    check(detector.receiveLevel(-42, at: 2.5), "A calibrated steady background can count as quiet")
    check(!detector.receiveLevel(.nan, at: 5), "Invalid samples must never send")
    check(!detector.receiveLevel(-70, at: .infinity), "Invalid timing must never send")
    detector = SpeechTurnDetection()
    check(!detector.receiveLevel(-70, at: 100), "A new capture must not inherit an old turn")

    detector = SpeechTurnDetection(audioOnly: true)
    _ = detector.receiveLevel(-65, at: 0)
    _ = detector.receiveLevel(-20, at: 1)
    check(!detector.receiveLevel(-70, at: 2.5), "A brief sound must not send a cloud turn")
    _ = detector.receiveLevel(-20, at: 3)
    _ = detector.receiveLevel(-24, at: 3.21)
    check(detector.heardSpeech, "Cloud recognition can use sustained audio without partial text")
    check(!detector.receiveLevel(-70, at: 4.7), "Cloud turns wait through the silence window")
    check(detector.receiveLevel(-70, at: 4.72), "Sustained audio followed by silence can send a cloud turn")

    var turn = StandardSpeechTurn()
    turn.receive("First phrase", final: true)
    check(turn.canFinishCommitted, "A finalized phrase can finish after the pause")
    turn.heardAudio()
    check(!turn.canFinishCommitted, "New audio must be drained before sending")
    turn.receive("and the", final: false)
    turn.receive("and the next phrase", final: false)
    check(turn.text == "First phrase and the next phrase", "Partial revisions replace, not duplicate")
    turn.receive("and the next phrase.", final: true)
    check(turn.text == "First phrase and the next phrase.", "Early final phrases belong to the same user turn")
    check(turn.canFinishCommitted, "A finalized continuation can finish")
    turn.receive("", final: false)
    check(turn.canFinishCommitted, "An empty replacement task must preserve committed speech")
    turn = StandardSpeechTurn()
    check(!turn.canFinishCommitted && turn.text.isEmpty, "New turns have no previous words")
    print("Native turn detection checks passed (silence, continuation, noise, reset, phrase finalization).")
  }
}
