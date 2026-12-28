import AppKit
import WebKit

/// Drives a separate test copy of the app. Never part of the real one: see scripts/mac-test.sh.
@MainActor final class Test {
  static let shared = Test()
  /// Links the app tried to open in another app.
  var opened: [String] = []
  /// Downloads land here instead of asking where to save.
  let folder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["TEST_FOLDER"]!, isDirectory: true)

  /// With the screen locked or asleep, macOS draws nothing and the page waits forever.
  /// These two stand in for the screen, so the tests also run on an unattended Mac.
  func prepare(_ setup: WKWebViewConfiguration) {
    setup.preferences.inactiveSchedulingPolicy = .none
    setup.userContentController.addUserScript(WKUserScript(source: """
      window.requestAnimationFrame = (draw) => setTimeout(() => draw(performance.now()), 16);
      window.cancelAnimationFrame = clearTimeout;
      window.IntersectionObserver = class {
        constructor(report) { this.report = report; }
        observe(target) { setTimeout(() => this.report([{ target, isIntersecting: true }]), 16); }
        unobserve() {}
        disconnect() {}
      };
      """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  }

  private func say(_ line: String) { FileHandle.standardError.write(Data((line + "\n").utf8)) }

  func start(_ app: AppDelegate) {
    let env = ProcessInfo.processInfo.environment
    Task { @MainActor in
      let script = try! String(contentsOfFile: env["TEST_SCRIPT"]!, encoding: .utf8)
      let backup = (try? Data(contentsOf: folder.appendingPathComponent("in.travelvault")))?.base64EncodedString() ?? ""
      while app.webView?.isLoading != false { try? await Task.sleep(for: .milliseconds(100)) }
      if env["TEST_STEP"] == "first" {
        await WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
        app.webView.load(URLRequest(url: Site.start))
        try? await Task.sleep(for: .milliseconds(300))
        while app.webView.isLoading { try? await Task.sleep(for: .milliseconds(100)) }
      }
      do {
        let result = try await app.webView.callAsyncJavaScript(script, arguments: ["step": env["TEST_STEP"]!, "backup": backup], contentWorld: .page)
        try? await Task.sleep(for: .seconds(1))
        if let shot = try? await app.webView.takeSnapshot(configuration: nil), let tiff = shot.tiffRepresentation {
          try? NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])?.write(to: folder.appendingPathComponent("\(env["TEST_STEP"]!).png"))
        }
        say("OK \(env["TEST_STEP"]!): \(result ?? ""), opened outside: \(opened), cleanup off: \(app.webView.configuration.websiteDataStore.value(forKey: "resourceLoadStatisticsEnabled") as? Bool == false)")
        exit(0)
      } catch {
        say("FAILED \(env["TEST_STEP"]!): \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error)")
        exit(1)
      }
    }
  }
}
