import AuthenticationServices
import CryptoKit
import ExpoModulesCore
import StoreKit
import UIKit

public final class ReparteeAccountModule: Module {
  private let signIn = AppleSignIn()

  public func definition() -> ModuleDefinition {
    Name("ReparteeAccount")

    Function("newRequestID") { UUID().uuidString }

    AsyncFunction("appProof") {
      (address: String, method: String, authorization: String, requestID: String, body: String) async throws -> [String: String] in
      guard let url = URL(string: address) else { throw URLError(.badURL) }
      return try await ManagedAppAttest.shared.headers(
        url: url, method: method, authorization: authorization, requestID: requestID, body: Data(body.utf8))
    }

    AsyncFunction("storeEnvironment") { (refresh: Bool) async -> String? in
      let result: VerificationResult<AppTransaction>?
      if refresh {
        result = try? await AppTransaction.refresh()
      } else {
        result = try? await AppTransaction.shared
      }
      guard case .verified(let transaction)? = result,
            transaction.bundleID == Bundle.main.bundleIdentifier else { return nil }
      switch transaction.environment {
      case .sandbox: return "sandbox"
      case .production: return "production"
      default: return nil
      }
    }

    AsyncFunction("signIn") { (nonce: String, promise: Promise) in
      self.signIn.start(nonce: nonce, forDeletion: false, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("confirmAccountDeletion") { (nonce: String, promise: Promise) in
      self.signIn.start(nonce: nonce, forDeletion: true, promise: promise)
    }.runOnQueue(.main)
  }
}

private final class AppleSignIn: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
  private var promise: Promise?
  private var controller: ASAuthorizationController?
  private var window: UIWindow?
  private var forDeletion = false

  func start(nonce: String, forDeletion: Bool, promise: Promise) {
    guard self.promise == nil, let window = UIApplication.shared.connectedScenes
      .compactMap({ $0 as? UIWindowScene }).filter({ $0.activationState == .foregroundActive })
      .flatMap({ $0.windows }).first(where: { $0.isKeyWindow }) else {
      promise.reject("APPLE_SIGN_IN", "Open Dialent before signing in.")
      return
    }
    self.promise = promise
    self.window = window
    self.forDeletion = forDeletion
    let request = ASAuthorizationAppleIDProvider().createRequest()
    request.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    let controller = ASAuthorizationController(authorizationRequests: [request])
    self.controller = controller
    controller.delegate = self
    controller.presentationContextProvider = self
    controller.performRequests()
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    window ?? ASPresentationAnchor()
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
    defer { clear() }
    guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
          let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else {
      promise?.reject("APPLE_SIGN_IN", "Apple didn’t return a valid sign-in response.")
      return
    }
    if forDeletion {
      guard let data = credential.authorizationCode,
            let code = String(data: data, encoding: .utf8), !code.isEmpty else {
        promise?.reject("APPLE_SIGN_IN", "Apple didn’t return an authorization code. Try again.")
        return
      }
      promise?.resolve(["identityToken": token, "authorizationCode": code])
    } else {
      ManagedAppAttest.selectUser(credential.user)
      promise?.resolve(token)
    }
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
    defer { clear() }
    if (error as? ASAuthorizationError)?.code == .canceled { promise?.resolve(nil) }
    else { promise?.reject("APPLE_SIGN_IN", "Could not sign in with Apple. Try again.") }
  }

  private func clear() {
    promise = nil
    controller = nil
    window = nil
  }
}
