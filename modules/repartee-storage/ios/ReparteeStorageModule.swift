import ExpoModulesCore
import Foundation

public final class ReparteeStorageModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReparteeStorage")

    Function("privateTransportReady") {
      ReparteePrivacySubscriber.isReady
    }

    Function("databaseDirectory") { () throws -> String in
      let files = FileManager.default
      let support = try files.url(
        for: .applicationSupportDirectory, in: .userDomainMask,
        appropriateFor: nil, create: true)
      var directory = support.appendingPathComponent("Repartee", isDirectory: true)
      try files.createDirectory(at: directory, withIntermediateDirectories: true)
      try files.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: directory.path)
      var properties = URLResourceValues()
      properties.isExcludedFromBackup = true
      try directory.setResourceValues(properties)
      return directory.path
    }
  }
}
