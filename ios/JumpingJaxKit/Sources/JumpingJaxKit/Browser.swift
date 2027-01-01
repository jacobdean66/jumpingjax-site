#if canImport(UIKit)
import SwiftUI
import UIKit
import WebKit

/// The web console shipped in Operations 1.0. Navigation, download, dialog and
/// error rules are unchanged.
@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    let app: AppFoundation
    let web: WKWebView
    private var profile: AppProfile { app.profile }
    @Published var current: String
    @Published var loading = false
    @Published var canGoBack = false
    @Published var error: String?
    @Published var downloadNotice = false
    @Published var external: URL?
    /// True when a section never opened, so opening it again cannot repeat a form.
    private(set) var failedOpening = false
    private var requestedPath: String?
    private var observations: [NSKeyValueObservation] = []

    init(_ app: AppFoundation) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = app.web
        web = WKWebView(frame: .zero, configuration: configuration)
        self.app = app
        self.current = app.profile.pages[0].path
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
        if requestedPath == nil, let url = web.url, profile.origin.owns(url) {
            current = section(url.path)
        }
    }

    private func section(_ path: String) -> String {
        profile.pages.filter { path == $0.path || path.hasPrefix($0.path + "/") }
            .max(by: { $0.path.count < $1.path.count })?.path ?? ""
    }

    func open(_ path: String) {
        guard !app.clearing, profile.destination(for: path, identity: app.identity) != nil,
              let url = profile.origin.url(path: path) else { return }
        error = nil
        failedOpening = false
        requestedPath = path
        current = section(path)
        loading = true
        web.load(URLRequest(url: url))
    }

    func retry() {
        // Only repeat a known dashboard GET. Never replay a form submission.
        open(requestedPath ?? (profile.pages.contains(where: { $0.path == current }) ? current : profile.pages[0].path))
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
        } else if profile.origin.owns(url) {
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                view.load(action.request)
            } else { decisionHandler(.allow) }
        } else {
            decisionHandler(.cancel)
            if let source = action.sourceFrame.request.url, profile.origin.owns(source),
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
            app.log.record(.error, "web", "HTTP \(http.statusCode) in \(section(http.url?.path ?? ""))")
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
        failedOpening = false
        sync()
    }

    private func failed(_ cause: Error) {
        let issue = cause as NSError
        if issue.code == NSURLErrorCancelled || (issue.domain == "WebKitErrorDomain" && issue.code == 102) { return }
        loading = false
        failedOpening = requestedPath != nil
        app.log.record("web", cause)
        error = "Unable to load the dashboard. Check your connection. Verify any pending changes before submitting again."
    }
    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError cause: Error) { failed(cause) }
    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError cause: Error) { failed(cause) }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
        loading = false
        app.log.record(.error, "web", "Web content process ended")
        error = "The dashboard closed unexpectedly. Check the latest status before repeating an action."
    }

    // Existing site controls may require JavaScript confirmation.
    private func dialog(_ message: String, frame: WKFrameInfo, prompt: String? = nil,
                        cancel: Bool = true, completion: @escaping (String?) -> Void) {
        guard let url = frame.request.url, profile.origin.owns(url),
              let root = web.window?.rootViewController, root.presentedViewController == nil
        else { completion(nil); return }
        let alert = UIAlertController(title: profile.name, message: message, preferredStyle: .alert)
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
#endif
