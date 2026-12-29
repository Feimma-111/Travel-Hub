import AppKit
import WebKit

/// Travel Hub for the Mac: one window around a copy of the web app that is stored inside this app.
/// Nothing is loaded from the internet, so it opens the same with or without a connection.
enum Site {
  static let scheme = "travelhub"
  /// Saved trips belong to this address. Changing it would leave them behind.
  static let start = URL(string: "travelhub://app/")!
  static let folder = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).standardizedFileURL
}

/// Answers travelhub:// addresses with the files in Resources/web.
final class SiteFiles: NSObject, WKURLSchemeHandler {
  private let types = [
    "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
    "css": "text/css; charset=utf-8", "json": "application/json", "webmanifest": "application/manifest+json",
    "woff2": "font/woff2", "png": "image/png", "svg": "image/svg+xml",
  ]

  private let ollama = OllamaRelay()

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    if url.path.hasPrefix("/ollama/") { return ollama.start(task) }
    let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
    let file = Site.folder.appendingPathComponent(path).standardizedFileURL
    let data = file.path.hasPrefix(Site.folder.path + "/") ? try? Data(contentsOf: file) : nil
    let headers = [
      "Content-Type": types[file.pathExtension] ?? "application/octet-stream",
      "Content-Length": String(data?.count ?? 0),
      "Cache-Control": "no-store",
    ]
    task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(data ?? Data())
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { ollama.stop(task) }
}

/// Passes the page's questions on to Ollama, and the answers back as they are written.
/// Ollama refuses pages it does not know. Asked from here, it needs no setup.
///   travelhub://app/ollama/api/chat?at=http://127.0.0.1:11434
final class OllamaRelay: NSObject, URLSessionDataDelegate {
  private lazy var session: URLSession = {
    let setup = URLSessionConfiguration.ephemeral
    // Loading a model can take minutes. The page has its own, shorter limits.
    setup.timeoutIntervalForRequest = 300
    setup.connectionProxyDictionary = [:]
    return URLSession(configuration: setup, delegate: self, delegateQueue: .main)
  }()
  private var running: [Int: (page: WKURLSchemeTask, request: URLSessionDataTask)] = [:]

  /// The same limits as the page's own security policy: Ollama's port, or a private Tailscale address.
  static func target(_ url: URL) -> URL? {
    let path = String(url.path.dropFirst("/ollama".count))
    guard ["/api/tags", "/api/version", "/api/chat"].contains(path),
          let at = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "at" })?.value,
          let base = URL(string: at), let host = base.host, ["http", "https"].contains(base.scheme),
          base.port == 11434 || (base.scheme == "https" && host.hasSuffix(".ts.net")) else { return nil }
    return URL(string: path, relativeTo: base)?.absoluteURL
  }

  func start(_ page: WKURLSchemeTask) {
    guard let target = Self.target(page.request.url!) else { return page.didFailWithError(URLError(.unsupportedURL)) }
    var request = URLRequest(url: target)
    request.httpMethod = page.request.httpMethod
    request.httpBody = page.request.httpBody
    if request.httpBody != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
    let task = session.dataTask(with: request)
    running[task.taskIdentifier] = (page, task)
    task.resume()
  }

  /// The page gave up. WebKit forbids answering it after this.
  func stop(_ page: WKURLSchemeTask) {
    for (id, pair) in running where pair.page === page {
      running[id] = nil
      pair.request.cancel()
    }
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
    guard let page = running[dataTask.taskIdentifier]?.page, let http = response as? HTTPURLResponse else { return completionHandler(.cancel) }
    let headers = ["Content-Type": http.value(forHTTPHeaderField: "Content-Type") ?? "application/json", "Cache-Control": "no-store"]
    page.didReceive(HTTPURLResponse(url: page.request.url!, statusCode: http.statusCode, httpVersion: "HTTP/1.1", headerFields: headers)!)
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    running[dataTask.taskIdentifier]?.page.didReceive(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let page = running.removeValue(forKey: task.taskIdentifier)?.page else { return }
    if let error { page.didFailWithError(error) } else { page.didFinish() }
  }

  /// Never follow a redirect: it could lead out of your own network.
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

/// Hears window.print() from the page.
final class PrintRequests: NSObject, WKScriptMessageHandler {
  private let run: @MainActor () -> Void
  init(_ run: @escaping @MainActor () -> Void) { self.run = run }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { run() }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  private(set) var window: NSWindow!
  private(set) var webView: WKWebView!
  /// Where each running download is written, and where it goes once it is complete.
  private var downloads: [ObjectIdentifier: (partial: URL, final: URL)] = [:]

  func applicationDidFinishLaunching(_ notification: Notification) {
    let setup = WKWebViewConfiguration()
    setup.setURLSchemeHandler(SiteFiles(), forURLScheme: Site.scheme)
    keepUnusedData(in: setup.websiteDataStore)
    // Mac web views ignore window.print(), so pass it on to the app.
    setup.userContentController.add(PrintRequests { [weak self] in self?.printPage() }, name: "print")
    setup.userContentController.addUserScript(WKUserScript(
      source: "window.print = () => window.webkit.messageHandlers.print.postMessage(null);", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    #if TESTING
    Test.shared.prepare(setup)
    #endif
    webView = WKWebView(frame: .zero, configuration: setup)
    webView.navigationDelegate = self
    webView.uiDelegate = self
    webView.allowsBackForwardNavigationGestures = true

    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 800),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "Travel Hub"
    window.contentMinSize = NSSize(width: 360, height: 560)
    window.tabbingMode = .disallowed
    window.isReleasedWhenClosed = false
    window.contentView = webView
    window.center()
    window.setFrameAutosaveName("main")

    NSApp.mainMenu = mainMenu()
    window.makeKeyAndOrderFront(nil)
    window.makeFirstResponder(webView)
    NSApp.activate()
    webView.load(URLRequest(url: Site.start))
  }

  /// Tracking prevention deletes a website's data when it has not been used for a while.
  /// This app has no other websites to be protected from, and its data is your trips.
  /// Apple offers no public setting for it, so check that the switch exists first.
  private func keepUnusedData(in store: WKWebsiteDataStore) {
    if store.responds(to: Selector(("_setResourceLoadStatisticsEnabled:"))) {
      store.setValue(false, forKey: "resourceLoadStatisticsEnabled")
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

  // MARK: Links

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
    if action.shouldPerformDownload { return decisionHandler(.download) }
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.scheme == Site.scheme { return decisionHandler(.allow) }
    decisionHandler(.cancel)
    openOutside(url)
  }

  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { openOutside(url) }
    return nil
  }

  /// Maps, official pages and phone numbers open in the app you normally use for them.
  private func openOutside(_ url: URL) {
    guard let scheme = url.scheme?.lowercased(), ["https", "http", "tel", "mailto", "geo"].contains(scheme) else { return }
    #if TESTING
    Test.shared.opened.append(url.absoluteString)
    #else
    if !NSWorkspace.shared.open(url) { warn("No app on this Mac can open that link.", url.absoluteString) }
    #endif
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

  // MARK: Files

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor (URL?) -> Void) {
    let partial = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    #if TESTING
    downloads[ObjectIdentifier(download)] = (partial, Test.shared.folder.appendingPathComponent(suggestedFilename))
    completionHandler(partial)
    #else
    let panel = NSSavePanel()
    panel.nameFieldStringValue = suggestedFilename
    panel.beginSheetModal(for: window) { [self] answer in
      guard answer == .OK, let final = panel.url else { return completionHandler(nil) }
      downloads[ObjectIdentifier(download)] = (partial, final)
      completionHandler(partial)
    }
    #endif
  }

  /// An older file with the same name is only replaced once the new one is complete.
  func downloadDidFinish(_ download: WKDownload) {
    guard let (partial, final) = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
    do {
      if FileManager.default.fileExists(atPath: final.path) {
        _ = try FileManager.default.replaceItemAt(final, withItemAt: partial)
      } else {
        try FileManager.default.moveItem(at: partial, to: final)
      }
    } catch {
      warn("The file was not saved.", error.localizedDescription)
    }
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    // Pressing Cancel also ends up here, but without an entry in the list.
    guard downloads.removeValue(forKey: ObjectIdentifier(download)) != nil else { return }
    warn("The file was not saved.", error.localizedDescription)
  }

  // MARK: Printing

  @objc private func printPage() {
    let info = NSPrintInfo.shared.copy() as! NSPrintInfo
    for side in [\NSPrintInfo.topMargin, \.bottomMargin, \.leftMargin, \.rightMargin] { info[keyPath: side] = 42 }
    info.isVerticallyCentered = false
    #if TESTING
    info.jobDisposition = .save
    info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = Test.shared.folder.appendingPathComponent("printed.pdf")
    #endif
    let job = webView.printOperation(with: info)
    #if TESTING
    job.showsPrintPanel = false
    job.showsProgressPanel = false
    #endif
    job.jobTitle = webView.title
    // Without a size, the pages come out empty.
    job.view?.frame = webView.bounds
    job.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
  }

  private func warn(_ title: String, _ detail: String) {
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = detail
    alert.beginSheetModal(for: window)
  }

  // MARK: Menus

  @objc private func goBack() { webView.goBack() }
  @objc private func goForward() { webView.goForward() }
  @objc private func zoomIn() { webView.pageZoom = min(2, webView.pageZoom + 0.1) }
  @objc private func zoomOut() { webView.pageZoom = max(0.6, webView.pageZoom - 0.1) }
  @objc private func actualSize() { webView.pageZoom = 1 }

  /// Copy, paste and undo only work in a Mac app that has menu items for them.
  private func mainMenu() -> NSMenu {
    typealias Item = (title: String, action: Selector?, key: String)
    func menu(_ title: String, _ groups: [[Item]]) -> NSMenuItem {
      let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
      let menu = NSMenu(title: title)
      for (index, group) in groups.enumerated() {
        if index > 0 { menu.addItem(.separator()) }
        for item in group { menu.addItem(withTitle: item.title, action: item.action, keyEquivalent: item.key) }
      }
      holder.submenu = menu
      return holder
    }
    let bar = NSMenu()
    bar.addItem(menu("Travel Hub", [
      [("About Travel Hub", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "")],
      [("Hide Travel Hub", #selector(NSApplication.hide(_:)), "h"), ("Show All", #selector(NSApplication.unhideAllApplications(_:)), "")],
      [("Quit Travel Hub", #selector(NSApplication.terminate(_:)), "q")],
    ]))
    bar.addItem(menu("File", [[("Print…", #selector(printPage), "p")]]))
    bar.addItem(menu("Edit", [
      [("Undo", Selector(("undo:")), "z"), ("Redo", Selector(("redo:")), "Z")],
      [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"),
       ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")],
    ]))
    bar.addItem(menu("View", [
      [("Back", #selector(goBack), "["), ("Forward", #selector(goForward), "]")],
      [("Actual Size", #selector(actualSize), "0"), ("Zoom In", #selector(zoomIn), "+"), ("Zoom Out", #selector(zoomOut), "-")],
      [("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "")],
    ]))
    let windows = menu("Window", [[
      ("Close", #selector(NSWindow.performClose(_:)), "w"), ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
    ]])
    bar.addItem(windows)
    NSApp.windowsMenu = windows.submenu
    return bar
  }
}

@main
enum Main {
  @MainActor static func main() {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    #if TESTING
    Test.shared.start(delegate)
    #endif
    withExtendedLifetime(delegate) { app.run() }
  }
}
