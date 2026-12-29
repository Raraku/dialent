import CryptoKit
import DeviceCheck
import Foundation

private final class NoAttestRedirects: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

/// Shared by Expo requests and native speech. Private keys stay in the Secure Enclave.
public actor ManagedAppAttest {
  public static let shared = ManagedAppAttest()

  private let service = DCAppAttestService.shared
  private let session: URLSession = {
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.timeoutIntervalForResource = 12
    return URLSession(configuration: config, delegate: NoAttestRedirects(), delegateQueue: nil)
  }()
  private var busy = false
  private var waiting: [CheckedContinuation<Void, Never>] = []
  private var rejectedUntil: [String: Date] = [:]

  private struct Challenge: Decodable {
    let nonce: String
    let registered: Bool
  }

  private static let userScope = "dialent.attest.user"
  private static func hash(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }

  // Choose a separate key when a different Apple account signs in. This local
  // selector is never sent to the server or used to establish account identity.
  static func selectUser(_ user: String) {
    UserDefaults.standard.set(hash(Data(user.utf8)), forKey: userScope)
  }

  public func headers(url: URL, method: String, authorization: String, requestID: String,
                      body: Data) async throws -> [String: String] {
    guard url.scheme == "https", url.host != nil, url.user == nil, url.password == nil,
          url.query == nil, url.fragment == nil, url.path.hasPrefix("/v1/"),
          let origin = URL(string: "/", relativeTo: url)?.absoluteURL else { throw URLError(.badURL) }

    // Actor methods can interleave at await. Serialize enrolment and signing,
    // leaving chat streams and audio uploads free to run concurrently.
    if busy { await withCheckedContinuation { waiting.append($0) } }
    busy = true
    defer {
      if waiting.isEmpty { busy = false } else { waiting.removeFirst().resume() }
    }
    try Task.checkCancellation()
    let defaults = UserDefaults.standard
    let scope = defaults.string(forKey: Self.userScope) ?? "guest"
    let prefix = "dialent.attest.key." + Self.hash(Data(origin.absoluteString.utf8)) + "."
    let slot = prefix + scope
    // The first sign-in can claim the key used to load the public-facing
    // catalog. Later accounts get separate keys, even on the same iPhone.
    let guest = prefix + "guest"
    if scope != "guest", defaults.string(forKey: slot) == nil,
       let initial = defaults.string(forKey: guest), !defaults.bool(forKey: guest + ".pending") {
      defaults.set(initial, forKey: slot)
      defaults.removeObject(forKey: guest)
    }
    if let until = rejectedUntil[slot], until > Date() { throw URLError(.userAuthenticationRequired) }
    var key = defaults.string(forKey: slot)
    guard var challenge = try await getChallenge(origin, key: key) else { return [:] }
    guard #available(iOS 27.0, *), service.isSupported else { throw URLError(.unsupportedURL) }

    if !challenge.registered {
      // Keep an unattested key across Apple outages. Once Apple certifies a
      // key, ask the server whether it registered before attempting recovery.
      let pending = slot + ".pending"
      let id: String
      if let existing = key, defaults.bool(forKey: pending) {
        id = existing
      } else {
        id = try await service.generateKey()
        defaults.set(id, forKey: slot)
        defaults.set(true, forKey: pending)
      }
      let attestation: Data
      do {
        let hash = Data(SHA256.hash(data: Data(challenge.nonce.utf8)))
        attestation = try await service.attestKey(id, clientDataHash: hash)
      } catch {
        if (error as? DCError)?.code != .serverUnavailable {
          defaults.removeObject(forKey: slot)
          defaults.removeObject(forKey: pending)
        }
        throw error
      }
      defaults.removeObject(forKey: pending)
      var request = URLRequest(url: origin.appendingPathComponent("v1/attest/keys"))
      request.httpMethod = "POST"
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = try JSONEncoder().encode([
        "key_id": id, "nonce": challenge.nonce, "attestation": attestation.base64EncodedString()
      ])
      let (_, response) = try await session.data(for: request)
      guard let http = response as? HTTPURLResponse, http.statusCode == 204 else {
        rejectedUntil[slot] = Date().addingTimeInterval(60)
        throw URLError(.userAuthenticationRequired)
      }
      guard let fresh = try await getChallenge(origin, key: id), fresh.registered else {
        throw URLError(.badServerResponse)
      }
      key = id
      challenge = fresh
    }

    guard let key else { throw URLError(.badServerResponse) }
    // The signed fields and their order are part of the dialent-v1 protocol.
    let payload = ["dialent-v1", challenge.nonce, method, url.path, requestID, authorization,
                   Self.hash(body)].joined(separator: "\n")
    let hash = Data(SHA256.hash(data: Data(payload.utf8)))
    do {
      let assertion = try await service.generateAssertion(key, clientDataHash: hash)
      return ["X-Dialent-Key": key, "X-Dialent-Challenge": challenge.nonce,
              "X-Dialent-Assertion": assertion.base64EncodedString()]
    } catch {
      if (error as? DCError)?.code == .invalidKey { defaults.removeObject(forKey: slot) }
      throw error
    }
  }

  private func getChallenge(_ origin: URL, key: String?) async throws -> Challenge? {
    var request = URLRequest(url: origin.appendingPathComponent("v1/attest/challenge"),
                             cachePolicy: .reloadIgnoringLocalCacheData)
    request.setValue(key, forHTTPHeaderField: "X-Dialent-Key")
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse, response.url == request.url else {
      throw URLError(.badServerResponse)
    }
    // The public self-hosted server predates this route (404). A local
    // sandbox can explicitly opt out (204). Both hosted origins require proof.
    let host = origin.host?.lowercased()
    if (http.statusCode == 404 || http.statusCode == 204) &&
       host != "api.dialent.app" && host != "api-dev.dialent.app" {
      return nil
    }
    guard http.statusCode == 200, data.count < 1024 else { throw URLError(.badServerResponse) }
    return try JSONDecoder().decode(Challenge.self, from: data)
  }
}
