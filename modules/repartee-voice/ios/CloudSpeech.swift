import AVFoundation
import Foundation
import ReparteeStorage

struct CloudSpeechError: LocalizedError {
  let message: String
  let code: String?
  init(_ message: String, code: String? = nil) {
    self.message = message
    self.code = code
  }
  var errorDescription: String? { message }
}

protocol TurnTranscription {
  func transcribe(_ wav: Data) async throws -> String
}

protocol ReplySynthesis {
  func synthesize(_ text: String) async throws -> Data
}

struct ManagedSpeech: TurnTranscription, ReplySynthesis {
  let baseURL: URL
  let token: String

  func transcribe(_ wav: Data) async throws -> String {
    let data = try await send("/v1/speech/transcriptions", body: wav, type: "audio/wav")
    return try JSONDecoder().decode(Transcript.self, from: data).text
  }

  func synthesize(_ text: String) async throws -> Data {
    try await send("/v1/speech/synthesis", body: json(["text": text]), type: "application/json")
  }

  private func send(_ path: String, body: Data, type: String) async throws -> Data {
    guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL else {
      throw CloudSpeechError("The Dialent service address is invalid.")
    }
    return try await SpeechHTTP.send(url, method: "POST", header: "Authorization", secret: "Bearer \(token)",
                                     body: body, type: type, managed: true)
  }
}

struct ElevenLabsSpeech: ReplySynthesis {
  let key: String
  let voice: String

  func synthesize(_ text: String) async throws -> Data {
    guard voice.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil,
          let url = URL(string: "https://api.elevenlabs.io/v1/text-to-speech/\(voice)?output_format=mp3_44100_128") else {
      throw CloudSpeechError("Enter a valid ElevenLabs voice ID.")
    }
    return try await SpeechHTTP.send(url, method: "POST", header: "xi-api-key", secret: key,
      body: json(["text": text, "model_id": "eleven_flash_v2_5"]), type: "application/json")
  }
}

struct OpenRouterSpeech: TurnTranscription, ReplySynthesis {
  let key: String
  let model: String
  var voice = ""
  var format = "mp3"

  func transcribe(_ wav: Data) async throws -> String {
    struct Request: Encodable {
      let model: String
      let input_audio: [String: String]
    }
    let request = Request(model: model, input_audio: ["data": wav.base64EncodedString(), "format": "wav"])
    let result = try await send("transcriptions", body: JSONEncoder().encode(request), accepts: "application/json")
    return try JSONDecoder().decode(Transcript.self, from: result).text
  }

  func synthesize(_ text: String) async throws -> Data {
    let mediaType: String
    let pcmSampleRate: Int?
    switch format {
    case "mp3": (mediaType, pcmSampleRate) = ("audio/mpeg", nil)
    case "wav": (mediaType, pcmSampleRate) = ("audio/wav", nil)
    case "pcm" where model.hasPrefix("heygen/"): (mediaType, pcmSampleRate) = ("audio/pcm", 44100)
    case "pcm" where model.hasPrefix("google/"): (mediaType, pcmSampleRate) = ("audio/pcm", 24000)
    default: throw CloudSpeechError("Choose an OpenRouter model with a supported playback format.")
    }
    var request = ["model": model, "input": text, "response_format": format]
    if !voice.isEmpty { request["voice"] = voice }
    let data = try await send("speech", body: json(request), accepts: mediaType)
    guard let pcmSampleRate else { return data }
    // Raw mono 16-bit PCM needs a container for AVAudioPlayer.
    guard data.count.isMultiple(of: 2) else {
      throw CloudSpeechError("OpenRouter returned incomplete audio. Try again.")
    }
    return waveHeader(bytes: data.count, sampleRate: pcmSampleRate) + data
  }

  private func send(_ path: String, body: Data, accepts: String) async throws -> Data {
    let url = URL(string: "https://openrouter.ai/api/v1/audio/" + path)!
    return try await SpeechHTTP.send(url, method: "POST", header: "Authorization", secret: "Bearer \(key)",
      body: body, type: "application/json", responseType: accepts)
  }
}

struct SonioxSpeech: TurnTranscription {
  let key: String

  private struct Record: Decodable {
    let id: UUID
    let status: String?
  }

  func transcribe(_ wav: Data) async throws -> String {
    let boundary = UUID().uuidString
    var multipart = Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"turn.wav\"\r\nContent-Type: audio/wav\r\n\r\n".utf8)
    multipart.append(wav)
    multipart.append(Data("\r\n--\(boundary)--\r\n".utf8))
    let decoder = JSONDecoder()
    let file = try decoder.decode(Record.self, from: try await send("/files", method: "POST", body: multipart,
      type: "multipart/form-data; boundary=\(boundary)"))
    let filePath = "/files/\(file.id.uuidString.lowercased())"
    defer { cleanup(filePath) }
    let job = try decoder.decode(Record.self, from: try await send("/transcriptions", method: "POST",
      body: json(["file_id": file.id.uuidString.lowercased(), "model": "stt-async-v6"]), type: "application/json"))
    let path = "/transcriptions/\(job.id.uuidString.lowercased())"
    defer { cleanup(path) }
    while true {
      let result = try decoder.decode(Record.self, from: try await send(path, method: "GET"))
      switch result.status {
      case "completed":
        return try decoder.decode(Transcript.self, from: try await send(path + "/transcript", method: "GET")).text
      case "queued", "processing":
        try await Task.sleep(nanoseconds: 400_000_000)
      default:
        throw CloudSpeechError("Soniox could not recognize this turn. Try again.")
      }
    }
  }

  private func cleanup(_ path: String) {
    // Cleanup should proceed when the audio operation has been cancelled.
    Task.detached(priority: .utility) { _ = try? await send(path, method: "DELETE") }
  }

  private func send(_ path: String, method: String, body: Data? = nil, type: String? = nil) async throws -> Data {
    let url = URL(string: "https://api.soniox.com/v1" + path)!
    return try await SpeechHTTP.send(url, method: method, header: "Authorization", secret: "Bearer \(key)", body: body, type: type)
  }
}

private func json(_ value: [String: String]) throws -> Data {
  try JSONEncoder().encode(value)
}

private struct Transcript: Decodable { let text: String }

private final class SpeechHTTP: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  private static let transport = SpeechHTTP()
  private static let session: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    configuration.timeoutIntervalForRequest = 55
    configuration.timeoutIntervalForResource = 60
    return URLSession(configuration: configuration, delegate: transport, delegateQueue: nil)
  }()

  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }

  static func send(_ url: URL, method: String, header: String, secret: String,
                   body: Data?, type: String?, managed: Bool = false, responseType: String? = nil) async throws -> Data {
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData,
                             timeoutInterval: method == "DELETE" ? 5 : 55)
    request.httpMethod = method
    request.httpBody = body
    request.setValue(secret, forHTTPHeaderField: header)
    request.setValue(type, forHTTPHeaderField: "Content-Type")
    let data: Data
    let response: URLResponse
    if managed {
      let id = UUID().uuidString
      request.setValue(id, forHTTPHeaderField: "X-Request-ID")
      func sendSigned() async throws -> (Data, URLResponse) {
        var signed = request
        do {
          let proof = try await ManagedAppAttest.shared.headers(
            url: url, method: method, authorization: secret, requestID: id, body: body ?? Data())
          for (name, value) in proof { signed.setValue(value, forHTTPHeaderField: name) }
        } catch {
          throw CloudSpeechError("Could not verify Dialent. Use the latest App Store version on iOS 27 or later.")
        }
        try Task.checkCancellation()
        return try await session.data(for: signed)
      }
      let first = try await sendSigned()
      if let http = first.1 as? HTTPURLResponse, http.statusCode == 409,
         http.value(forHTTPHeaderField: "X-Dialent-Attest") == "retry" {
        (data, response) = try await sendSigned()
      } else {
        (data, response) = first
      }
    } else {
      (data, response) = try await session.data(for: request)
    }
    guard let response = response as? HTTPURLResponse, response.url == url,
          (200..<300).contains(response.statusCode), data.count <= 4 * 1024 * 1024 else {
      switch (response as? HTTPURLResponse)?.statusCode {
      case 402 where managed:
        throw CloudSpeechError("You’re out of credits.", code: "insufficient_credits")
      case 402 where url.host == "openrouter.ai":
        throw CloudSpeechError("Your OpenRouter account has insufficient credits for this request.")
      case 401 where managed:
        throw CloudSpeechError("Open Credits & providers to reconnect.", code: "managed_account_required")
      case 403 where managed:
        throw CloudSpeechError("Could not verify Dialent. Update the app from the App Store and try again.")
      case 401, 403:
        throw CloudSpeechError("The speech provider rejected access. Check your provider key.")
      case 400 where url.host == "openrouter.ai", 404 where url.host == "openrouter.ai":
        throw CloudSpeechError("OpenRouter rejected this speech request. Check the model and voice in Settings.")
      case 429:
        throw CloudSpeechError("The speech provider is busy. Try again in a moment.")
      default:
        throw CloudSpeechError("The speech service is unavailable. Try again.")
      }
    }
    if let responseType {
      let actualType = response.value(forHTTPHeaderField: "Content-Type")?.split(separator: ";").first.map(String.init)
      guard !data.isEmpty, actualType == responseType else {
        throw CloudSpeechError("OpenRouter returned an unexpected speech response. Try again.")
      }
    }
    return data
  }
}

// The tap is the sole writer. Detaching it from SpeechAudioInput synchronizes
// with the main queue before we read the recorded PCM.
final class SpeechTurnRecording: @unchecked Sendable {
  private let sampleRate: Int
  private let sampleLimit: Int
  private var samples: [Int16] = []

  init(format: AVAudioFormat) throws {
    sampleRate = Int(format.sampleRate)
    guard (8000...96000).contains(sampleRate), format.commonFormat == .pcmFormatFloat32 else {
      throw CloudSpeechError("This microphone format is unavailable for cloud recognition.")
    }
    sampleLimit = sampleRate * 45
    samples.reserveCapacity(sampleLimit)
  }

  func append(_ buffer: AVAudioPCMBuffer) {
    guard let channel = buffer.floatChannelData?[0] else { return }
    let count = min(Int(buffer.frameLength), sampleLimit - samples.count)
    for i in 0..<count {
      let sample = channel[i * buffer.stride]
      let clamped = sample.isFinite ? min(1, max(-1, sample)) : 0
      samples.append(Int16(clamped * Float(Int16.max)).littleEndian)
    }
  }

  var isEmpty: Bool { samples.isEmpty }

  func wave() -> Data {
    let bytes = samples.count * MemoryLayout<Int16>.stride
    var wav = waveHeader(bytes: bytes, sampleRate: sampleRate)
    samples.withUnsafeBytes { wav.append(contentsOf: $0) }
    return wav
  }
}

private func waveHeader(bytes: Int, sampleRate: Int) -> Data {
  var wav = Data(capacity: 44 + bytes)
  func number<T: FixedWidthInteger>(_ value: T) {
    var little = value.littleEndian
    withUnsafeBytes(of: &little) { wav.append(contentsOf: $0) }
  }
  wav.append(Data("RIFF".utf8))
  number(UInt32(bytes + 36))
  wav.append(Data("WAVEfmt ".utf8))
  number(UInt32(16))
  number(UInt16(1))
  number(UInt16(1))
  number(UInt32(sampleRate))
  number(UInt32(sampleRate * 2))
  number(UInt16(2))
  number(UInt16(16))
  wav.append(Data("data".utf8))
  number(UInt32(bytes))
  return wav
}
