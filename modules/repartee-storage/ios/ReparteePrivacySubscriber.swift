import Expo
import ExpoModulesCore
import Foundation
import UIKit

public final class ReparteePrivacySubscriber: ExpoAppDelegateSubscriber {
  private(set) static var isReady = false

  public func application(
    _ application: UIApplication,
    willFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    ExpoFetchCustomExtension.setCustomURLSessionConfigurationProvider {
      let configuration = URLSessionConfiguration.ephemeral
      configuration.urlCache = nil
      configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
      configuration.httpCookieStorage = nil
      configuration.httpCookieAcceptPolicy = .never
      configuration.httpShouldSetCookies = false
      configuration.urlCredentialStorage = nil
      let useWiFiOnly = Bundle.main.infoDictionary?["ReactNetworkForceWifiOnly"] as? Bool ?? false
      configuration.allowsCellularAccess = !useWiFiOnly
      return configuration
    }

    do {
      try Self.clearLegacyCache()
      Self.isReady = true
    } catch {
      // Retry the cleanup on the next launch and keep inference disabled until it succeeds.
    }
    return true
  }

  private static func clearLegacyCache() throws {
    URLCache.shared.removeAllCachedResponses()
    URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0, directory: nil)

    // Drop the old CFNetwork database and sidecars, including bytes in unused pages.
    let files = FileManager.default
    let caches = try files.url(
      for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    if let identifier = Bundle.main.bundleIdentifier {
      let directory = caches.appendingPathComponent(identifier, isDirectory: true)
      for name in ["Cache.db", "Cache.db-wal", "Cache.db-shm", "Cache.db-journal", "fsCachedData"] {
        let entry = directory.appendingPathComponent(name)
        if files.fileExists(atPath: entry.path) {
          try files.removeItem(at: entry)
        }
      }
    }
  }
}
