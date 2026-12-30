import SwiftUI
import WebKit
import UIKit

struct Business: Decodable {
    struct Page: Decodable, Identifiable {
        let title, icon, path: String
        var id: String { path }
    }
    let name: String
    let origin: URL
    let pages: [Page]

    static func read() -> Business? {
        guard let file = Bundle.main.url(forResource: "Profiles", withExtension: "json"),
              let data = try? Data(contentsOf: file),
              let config = try? JSONDecoder().decode(Self.self, from: data),
              config.origin.scheme == "https", config.origin.host != nil,
              config.origin.user == nil, config.origin.password == nil,
              !config.pages.isEmpty,
              Set(config.pages.map(\.path)).count == config.pages.count,
              config.pages.allSatisfy({ $0.path.hasPrefix("/") && !$0.path.contains("..") })
        else { return nil }
        return config
    }

    func owns(_ url: URL) -> Bool {
        url.scheme == "https" && url.host?.lowercased() == origin.host?.lowercased()
        && (url.port ?? 443) == (origin.port ?? 443) && url.user == nil && url.password == nil
    }
}

@main
struct OperationsApp: App {
    private let config = Business.read()
    @State private var generation = UUID()
    var body: some Scene {
        WindowGroup {
            if let config {
                Console(business: config, generation: $generation).id(generation)
            } else {
                Text("Business settings unavailable. Check Profiles.json.").padding()
            }
        }
    }
}

@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    let business: Business
    let web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    @Published var current: String
    @Published var loading = false
    @Published var canGoBack = false
    @Published var error: String?
    @Published var downloadNotice = false
    @Published var external: URL?
    @Published var clearing = false
    private var requestedPath: String?
    private var observations: [NSKeyValueObservation] = []

    init(_ business: Business) {
        self.business = business
        self.current = business.pages[0].path
        super.init()
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        observations = [
            web.observe(\.url, options: [.new]) { [weak self] _, _ in
                Task { @MainActor in self?.sync() }
            },
            web.observe(\.canGoBack, options: [.new]) { [weak self] _, _ in
                Task { @MainActor in self?.sync() }
            }
        ]
    }

    private func sync() {
        canGoBack = web.canGoBack
        if requestedPath == nil, let url = web.url, business.owns(url) {
            current = business.pages.filter { url.path == $0.path || url.path.hasPrefix($0.path + "/") }
                .max(by: { $0.path.count < $1.path.count })?.path ?? ""
        }
    }

    func open(_ path: String) {
        guard !clearing, business.pages.contains(where: { $0.path == path }) else { return }
        error = nil
        requestedPath = path
        current = path
        loading = true
        web.load(URLRequest(url: business.origin.appendingPathComponent(String(path.dropFirst()))))
    }

    func retry() {
        // Only repeat a known dashboard GET. Never replay a form submission.
        open(requestedPath ?? (business.pages.contains(where: { $0.path == current }) ? current : business.pages[0].path))
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
        } else if business.owns(url) {
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                view.load(action.request)
            } else { decisionHandler(.allow) }
        } else {
            decisionHandler(.cancel)
            if let source = action.sourceFrame.request.url, business.owns(source),
               ["https", "tel", "mailto", "sms"].contains(url.scheme ?? "") { external = url }
            loading = false
        }
    }

    func webView(_ view: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let file = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
        if file?.lowercased().hasPrefix("attachment") == true || !response.canShowMIMEType {
            loading = false
            downloadNotice = true
            decisionHandler(.cancel)
            return
        }
        if response.isForMainFrame, let http = response.response as? HTTPURLResponse,
           http.statusCode >= 400 {
            error = "The dashboard returned HTTP \(http.statusCode). Check your access or try again."
            loading = false
            decisionHandler(.cancel)
        } else { decisionHandler(.allow) }
    }

    func webView(_ view: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        loading = true
        error = nil
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        loading = false
        requestedPath = nil
        sync()
    }

    private func failed(_ cause: Error) {
        let issue = cause as NSError
        if issue.code == NSURLErrorCancelled || (issue.domain == "WebKitErrorDomain" && issue.code == 102) { return }
        loading = false
        error = "Unable to load the dashboard. Check your connection. Verify any pending changes before submitting again."
    }
    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError cause: Error) { failed(cause) }
    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError cause: Error) { failed(cause) }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
        loading = false
        error = "The dashboard closed unexpectedly. Check the latest status before repeating an action."
    }

    // Existing site controls may require JavaScript confirmation.
    private func dialog(_ message: String, frame: WKFrameInfo, prompt: String? = nil,
                        cancel: Bool = true, completion: @escaping (String?) -> Void) {
        guard let url = frame.request.url, business.owns(url),
              let root = web.window?.rootViewController, root.presentedViewController == nil
        else { completion(nil); return }
        let alert = UIAlertController(title: business.name, message: message, preferredStyle: .alert)
        if let prompt { alert.addTextField { $0.text = prompt } }
        if cancel { alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completion(nil) }) }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
            completion(alert?.textFields?.first?.text ?? "")
        })
        root.present(alert, animated: true)
    }
    func webView(_ view: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        dialog(message, frame: frame, cancel: false) { _ in completionHandler() }
    }
    func webView(_ view: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        dialog(message, frame: frame) { completionHandler($0 != nil) }
    }
    func webView(_ view: WKWebView, runJavaScriptTextInputPanelWithPrompt message: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        dialog(message, frame: frame, prompt: defaultText ?? "", completion: completionHandler)
    }
}

@MainActor
struct WebPanel: UIViewRepresentable {
    let browser: Browser
    func makeUIView(context: Context) -> WKWebView {
        let web = browser.web
        if web.url == nil && !web.isLoading {
            DispatchQueue.main.async { browser.retry() }
        }
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

@MainActor
struct Console: View {
    let business: Business
    @Environment(\.scenePhase) private var phase
    @Environment(\.openURL) private var openURL
    @StateObject private var browser: Browser
    @State private var confirmClear = false
    @Binding private var generation: UUID
    private let navy = Color(red: 0.06, green: 0.12, blue: 0.24)
    private let mint = Color(red: 0.36, green: 0.90, blue: 0.92)

    init(business: Business, generation: Binding<UUID>) {
        self._generation = generation
        self.business = business
        _browser = StateObject(wrappedValue: Browser(business))
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button { browser.web.goBack() } label: {
                    Image(systemName: "chevron.left").frame(width: 44, height: 44)
                }.disabled(!browser.canGoBack).accessibilityLabel("Go back")
                Text(business.name).font(.headline)
                Spacer()
                if browser.loading { ProgressView().tint(mint) }
                Menu {
                    Button("Reload section") { browser.retry() }
                    Button("Open section in Safari") {
                        let path = business.pages.first { $0.path == browser.current }?.path ?? business.pages[0].path
                        openURL(business.origin.appendingPathComponent(String(path.dropFirst())))
                    }
                    Button("Clear sign-in on this device", role: .destructive) { confirmClear = true }
                } label: { Image(systemName: "ellipsis.circle").frame(width: 44, height: 44) }
                .accessibilityLabel("App settings")
            }.font(.title3).foregroundStyle(.white).padding(.horizontal, 6).background(navy)
            ZStack {
                WebPanel(browser: browser).frame(maxWidth: .infinity, maxHeight: .infinity)
                if let error = browser.error {
                    Color(uiColor: .systemBackground)
                    VStack(spacing: 18) {
                        Image(systemName: "exclamationmark.triangle").font(.largeTitle)
                        Text(error).multilineTextAlignment(.center)
                        Button("Reopen section") { browser.retry() }.buttonStyle(.borderedProminent)
                    }.padding(30)
                }
            }
            HStack(spacing: 0) {
                ForEach(business.pages) { page in
                    let selected = browser.current == page.path
                    Button { if page.path == business.pages.first?.path || browser.web.url?.path != page.path || browser.error != nil { browser.open(page.path) } } label: {
                        VStack(spacing: 5) {
                            Image(systemName: page.icon).font(.system(size: 18, weight: .semibold))
                            Text(page.title).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.65)
                        }.frame(maxWidth: .infinity, minHeight: 55).contentShape(Rectangle())
                    }.foregroundStyle(selected ? mint : .white)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }.background(navy)
        }
        .disabled(browser.clearing)
        .overlay {
            if phase != .active || browser.clearing {
                navy.ignoresSafeArea().overlay { Text(business.name).font(.title.bold()).foregroundStyle(.white) }
            }
        }
        .alert("Open outside the app?", isPresented: Binding(get: { browser.external != nil }, set: { if !$0 { browser.external = nil } }),
               presenting: browser.external) { url in
            Button("Cancel", role: .cancel) {}
            Button("Open") { openURL(url) }
        } message: { url in Text(url.host ?? url.scheme ?? "External app") }
        .alert("Download in Safari", isPresented: $browser.downloadNotice) {
            Button("Cancel", role: .cancel) {}
            Button("Open section") {
                openURL(business.origin.appendingPathComponent(String(browser.current.dropFirst())))
            }
        } message: { Text("Open this section in Safari, sign in if prompted and select the file again.") }
        .alert("Clear local sign-in?", isPresented: $confirmClear) {
            Button("Cancel", role: .cancel) {}
            Button("Clear", role: .destructive) {
                browser.clearing = true
                browser.web.stopLoading()
                let store = browser.web.configuration.websiteDataStore
                store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {
                    browser.clearing = false
                    generation = UUID()
                }
            }
        } message: { Text("Removes website data from this app. Use the dashboard’s sign-out control to end your server session.") }
    }
}
