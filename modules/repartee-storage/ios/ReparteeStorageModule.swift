import ExpoModulesCore
import Foundation
import ImageIO
import PDFKit
import UIKit
import UniformTypeIdentifiers
import Vision

public final class ReparteeStorageModule: Module {
  private let contextFilePicker = ContextFilePicker()

  public func definition() -> ModuleDefinition {
    Name("ReparteeStorage")

    Function("privateTransportReady") {
      ReparteePrivacySubscriber.isReady
    }

    AsyncFunction("copyDiagnostics") { (text: String) in
      await MainActor.run { UIPasteboard.general.string = text }
    }

    AsyncFunction("pickContextFile") {
      (documentExtensions: [String], byteLimit: Int, textLimit: Int, promise: Promise) in
      MainActor.assumeIsolated {
        guard let presenter = self.appContext?.utilities?.currentViewController() else {
          promise.resolve(["error": "Could not open Files. Try again."])
          return
        }
        self.contextFilePicker.present(
          from: presenter, documents: documentExtensions,
          byteLimit: byteLimit, textLimit: textLimit, promise: promise)
      }
    }.runOnQueue(.main)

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

private final class ContextFilePicker: NSObject, UIDocumentPickerDelegate,
  UIAdaptivePresentationControllerDelegate {
  private static let imageExtensions = ["jpg", "jpeg", "png", "heic", "heif"]
  private var selection: ((URL?) -> Void)?

  @MainActor
  func present(
    from presenter: UIViewController, documents: [String], byteLimit: Int, textLimit: Int,
    promise: Promise
  ) {
    guard selection == nil, presenter.presentedViewController == nil else {
      promise.resolve(["error": "Could not open Files. Try again."])
      return
    }
    let extensions = Set(documents + Self.imageExtensions + ["pdf"])
    let types = extensions.compactMap { UTType(filenameExtension: $0) }
    let picker = UIDocumentPickerViewController(
      forOpeningContentTypes: [.plainText] + types, asCopy: false)
    picker.delegate = self
    picker.presentationController?.delegate = self
    selection = { url in
      guard let url else {
        promise.resolve()
        return
      }
      DispatchQueue.global(qos: .userInitiated).async {
        let result = Self.read(
          url, formats: extensions, byteLimit: byteLimit, textLimit: textLimit)
        promise.resolve(result as Any)
      }
    }
    presenter.present(picker, animated: true)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    finish(urls.first)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finish(nil)
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    finish(nil)
  }

  private func finish(_ url: URL?) {
    let selected = selection
    selection = nil
    selected?(url)
  }

  private static func read(
    _ url: URL, formats: Set<String>, byteLimit: Int, textLimit: Int
  ) -> [String: Any] {
    let kind = url.pathExtension.lowercased()
    guard formats.contains(kind) else {
      return ["error": "Choose one of the supported file formats."]
    }
    let accessing = url.startAccessingSecurityScopedResource()
    defer { if accessing { url.stopAccessingSecurityScopedResource() } }

    var coordinationError: NSError?
    var result: [String: Any] = ["error": "Could not read this file from Files. Try again."]
    let name = url.lastPathComponent
    NSFileCoordinator(filePresenter: nil).coordinate(
      readingItemAt: url, options: [], error: &coordinationError
    ) { coordinatedURL in
      do {
        let values = try coordinatedURL.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard values.isRegularFile == true else { return }
        guard (values.fileSize ?? 0) <= byteLimit else {
          result = ["error": "Choose a file under 10 MB."]
          return
        }
        let handle = try FileHandle(forReadingFrom: coordinatedURL)
        defer { try? handle.close() }
        let data = try handle.read(upToCount: byteLimit + 1) ?? Data()
        guard data.count <= byteLimit else {
          result = ["error": "Choose a file under 10 MB."]
          return
        }

        if kind == "pdf" {
          result = extractPDF(data, name: name, limit: textLimit)
        } else if Self.imageExtensions.contains(kind) {
          let source = CGImageSourceCreateWithData(data as CFData, nil)
          let options = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 2400,
          ] as CFDictionary
          guard let source, let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else {
            result = ["error": "Could not open this image."]
            return
          }
          let text = recognizeText(in: image)
          result = ["name": name, "text": text, "partial": false]
        } else {
          result = ["name": name, "bytes": data]
        }
      } catch {
        // Files and provider errors may include private paths.
      }
    }
    return result
  }

  private static func extractPDF(_ data: Data, name: String, limit: Int) -> [String: Any] {
    guard let pdf = PDFDocument(data: data) else {
      return ["error": "Could not open this PDF."]
    }
    guard !pdf.isLocked else {
      return ["error": "This PDF is locked. Choose an unlocked copy."]
    }
    let pageCount = min(pdf.pageCount, 8)
    var text = ""
    var partial = pdf.pageCount > pageCount
    for index in 0..<pageCount {
      let pageText = autoreleasepool { () -> String in
        guard let page = pdf.page(at: index) else { return "" }
        let characters = (page.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !characters.isEmpty { return characters }
        guard let reference = page.pageRef, let image = renderPage(reference) else { return "" }
        return recognizeText(in: image)
      }
      if pageText.isEmpty { continue }
      if !text.isEmpty { text += "\n\n" }
      text += pageText
      if text.utf16.count > limit {
        partial = true
        text = String(decoding: text.utf16.prefix(limit + 1), as: UTF16.self)
        break
      }
    }
    return ["name": name, "text": text, "partial": partial]
  }

  private static func renderPage(_ page: CGPDFPage) -> CGImage? {
    let box = page.getBoxRect(.cropBox)
    guard box.width.isFinite, box.height.isFinite, box.width > 0, box.height > 0 else {
      return nil
    }
    let longest = max(box.width, box.height)
    let sideways = page.rotationAngle % 180 != 0
    let width = max(1, Int((sideways ? box.height : box.width) / longest * 1800))
    let height = max(1, Int((sideways ? box.width : box.height) / longest * 1800))
    guard let canvas = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
    ) else { return nil }
    let rect = CGRect(x: 0, y: 0, width: width, height: height)
    canvas.setFillColor(gray: 1, alpha: 1)
    canvas.fill(rect)
    canvas.concatenate(page.getDrawingTransform(.cropBox, rect: rect, rotate: 0, preserveAspectRatio: true))
    canvas.drawPDFPage(page)
    return canvas.makeImage()
  }

  private static func recognizeText(in image: CGImage) -> String {
    let request = VNRecognizeTextRequest()
    request.automaticallyDetectsLanguage = true
    do {
      try VNImageRequestHandler(cgImage: image).perform([request])
      return request.results?.compactMap { $0.topCandidates(1).first?.string }
        .joined(separator: "\n") ?? ""
    } catch {
      return ""
    }
  }
}
