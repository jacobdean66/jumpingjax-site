#if canImport(UIKit)
import SwiftUI

/// A whole app from its Profiles.json. Pass `content` to use native screens in
/// place of the web dashboard; sign-in, lock and branding still apply.
@MainActor
public struct FoundationRoot<Content: View>: View {
    private let loaded: Result<AppProfile, Error>
    private let make: @MainActor (AppProfile) -> AppFoundation
    private let content: (AppFoundation) -> Content

    public init(make: @escaping @MainActor (AppProfile) -> AppFoundation = { AppFoundation(profile: $0) },
                @ViewBuilder content: @escaping (AppFoundation) -> Content) {
        loaded = Result { try AppProfile.load() }
        self.make = make
        self.content = content
    }

    public var body: some View {
        switch loaded {
        case .success(let profile): Frame(make(profile), content: content)
        case .failure(let error):
            Text("Business settings unavailable. \(error.localizedDescription)").multilineTextAlignment(.center).padding()
        }
    }

    @MainActor
    private struct Frame: View {
        @StateObject private var app: AppFoundation
        @Environment(\.scenePhase) private var phase
        private let content: (AppFoundation) -> Content

        init(_ app: @autoclosure @escaping () -> AppFoundation, content: @escaping (AppFoundation) -> Content) {
            _app = StateObject(wrappedValue: app())
            self.content = content
        }

        private var blocked: Bool { app.lock.isLocked || app.clearing || !app.ready }
        // Also hides the screen in the app switcher. Does not disable it then:
        // that would close the keyboard whenever a system panel appears.
        private var covered: Bool { phase != .active || blocked }

        var body: some View {
            ZStack {
                if app.ready {
                    if app.profile.signIn == .staff && app.session == nil { SignInScreen(app: app) }
                    else { content(app).id(app.generation) }
                }
            }
            .disabled(blocked).accessibilityHidden(covered)
            .overlay {
                if app.lock.isLocked { LockScreen(app: app) }
                else if covered { BrandCover(name: app.profile.name) { EmptyView() } }
            }
            .environment(\.brand, app.profile.brand)
            .task { await app.start() }
            .onAppear { app.phaseChanged(phase) }
            .onChange(of: phase) { app.phaseChanged($0) }
            .onReceive(app.connection.$isOnline.dropFirst()) { if $0 { Task { await app.loadAccess(); await app.sendQueued() } } }
            .onReceive(PushController.shared.$token.dropFirst()) { _ in Task { @MainActor in await app.registerPush() } }
        }
    }
}

@MainActor
public extension FoundationRoot where Content == DashboardScreen {
    init() { self.init(content: { DashboardScreen(app: $0) }) }
}

@MainActor
public struct SignInScreen: View {
    private enum Field { case username, password }
    @ObservedObject private var app: AppFoundation
    @State private var username = ""
    @State private var password = ""
    @State private var problem: String?
    @State private var working = false
    @FocusState private var focus: Field?
    public init(app: AppFoundation) { self.app = app }

    public var body: some View {
        BrandCover(name: app.profile.name) {
            VStack(spacing: 14) {
                Group {
                    TextField("Username", text: $username).textContentType(.username).textInputAutocapitalization(.never)
                        .autocorrectionDisabled().focused($focus, equals: .username).submitLabel(.next).onSubmit { focus = .password }
                    SecureField("Password", text: $password).textContentType(.password)
                        .focused($focus, equals: .password).submitLabel(.go).onSubmit(submit)
                }
                .foregroundStyle(Color.primary).padding(14)
                .background(Color(uiColor: .systemBackground), in: RoundedRectangle(cornerRadius: 12))
                if let problem { Text(problem).font(.callout).multilineTextAlignment(.center).accessibilityAddTraits(.updatesFrequently) }
                Button(action: submit) { if working { ProgressView().tint(.black) } else { Text("Sign in") } }
                    .buttonStyle(BrandButtonStyle()).disabled(working || username.isEmpty || password.isEmpty)
                    .accessibilityLabel(working ? "Signing in" : "Sign in")
            }
        }
    }

    private func submit() {
        guard !working, !username.isEmpty, !password.isEmpty else { return }
        working = true
        problem = nil
        Task {
            do { try await app.signIn(SignInForm(username: username, password: password)) }
            catch APIError.unauthorized { problem = "Check your username and password." }
            catch { problem = (error as? APIError)?.errorDescription ?? "Sign-in could not be completed." }
            password = ""
            working = false
        }
    }
}

@MainActor
public struct LockScreen: View {
    @ObservedObject private var app: AppFoundation
    @State private var confirmSignOut = false
    public init(app: AppFoundation) { self.app = app }

    public var body: some View {
        BrandCover(name: app.profile.name) {
            Image(systemName: "lock.fill").font(.largeTitle).accessibilityLabel("Locked")
            if let message = app.lockMessage { Text(message).multilineTextAlignment(.center) }
            Button("Unlock") { Task { await app.unlock() } }.buttonStyle(BrandButtonStyle())
            Button("Sign out instead") { confirmSignOut = true }.frame(minHeight: 44).disabled(app.clearing)
        }
        .alert("Sign out on this device?", isPresented: $confirmSignOut) {
            Button("Cancel", role: .cancel) {}
            Button("Sign out", role: .destructive) { Task { await app.signOutFromLock() } }
        } message: { Text("You will need your username and password to return.") }
    }
}

/// The web dashboard with shared header, tabs, offline notice and menu.
@MainActor
public struct DashboardScreen: View {
    @ObservedObject private var app: AppFoundation
    @ObservedObject private var connection: ConnectionMonitor
    @ObservedObject private var push = PushController.shared
    @StateObject private var browser: Browser
    @Environment(\.openURL) private var openURL
    @Environment(\.brand) private var brand
    @Environment(\.scenePhase) private var phase
    @State private var confirmClear = false
    @State private var showReport = false
    @State private var notice: String?

    public init(app: AppFoundation) {
        self.app = app
        connection = app.connection
        _browser = StateObject(wrappedValue: Browser(app))
    }

    private func safariURL() -> URL {
        let path = app.pages.first { $0.path == browser.current }?.path ?? app.profile.pages[0].path
        return app.profile.origin.url(path: path) ?? app.profile.origin.url
    }

    public var body: some View {
        VStack(spacing: 0) {
            header
            if !connection.isOnline { StatusBanner("You are offline. This page may be out of date.", icon: "wifi.slash") }
            ZStack {
                WebPanel(browser: browser).frame(maxWidth: .infinity, maxHeight: .infinity)
                if let error = browser.error { ErrorPanel(error, action: "Reopen section") { browser.retry() } }
            }
            BrandTabBar(pages: app.pages, current: browser.current) { page in
                if page.path == app.profile.pages.first?.path || browser.web.url?.path != page.path || browser.error != nil { browser.open(page.path) }
            }
        }
        .onReceive(connection.$isOnline.dropFirst()) { if $0 && browser.failedOpening { browser.retry() } }
        .onAppear { openFromPush() }
        .onChange(of: push.opened != nil) { if $0 { openFromPush() } }
        .onChange(of: app.session) { _ in openFromPush() }
        .onChange(of: app.lock.isLocked) { if !$0 { openFromPush() } }
        .onChange(of: phase) { if $0 == .background { showReport = false } }
        .sheet(isPresented: $showReport) { DiagnosticsScreen(app: app) }
        .alert("Open outside the app?", isPresented: Binding(get: { browser.external != nil }, set: { if !$0 { browser.external = nil } }),
               presenting: browser.external) { url in
            Button("Cancel", role: .cancel) {}
            Button("Open") { openURL(url) }
        } message: { url in Text(url.host ?? url.scheme ?? "External app") }
        .alert("Download in Safari", isPresented: $browser.downloadNotice) {
            Button("Cancel", role: .cancel) {}
            Button("Open section") { openURL(safariURL()) }
        } message: { Text("Open this section in Safari, sign in if prompted and select the file again.") }
        .alert("Clear local sign-in?", isPresented: $confirmClear) {
            Button("Cancel", role: .cancel) {}
            Button("Clear", role: .destructive) { browser.web.stopLoading(); Task { await app.clear() } }
        } message: { Text("Removes website data from this app. Use the dashboard’s sign-out control to end your server session.") }
        .alert(notice ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) { Button("OK") {} }
    }

    private var header: some View {
        HStack {
            Button { browser.web.goBack() } label: {
                Image(systemName: "chevron.left").frame(width: 44, height: 44)
            }.disabled(!browser.canGoBack).accessibilityLabel("Go back")
            Text(app.profile.name).font(.headline)
            Spacer()
            if browser.loading { ProgressView().tint(Color(brand.accent)) }
            Menu {
                if let person = app.identity { Section("\(person.name) · \(person.role.rawValue.capitalized)") { sectionActions } } else { sectionActions }
                if app.lock.mode == .optional {
                    Button(app.lock.userEnabled ? "Turn off Face ID or passcode lock" : "Turn on Face ID or passcode lock") {
                        Task { notice = await app.setLock(!app.lock.userEnabled) }
                    }
                }
                if app.profile.push.enabled && push.token == nil {
                    Button("Turn on notifications") { Task { await push.enable(); notice = push.problem } }
                }
                Button("Problem report") { showReport = true }
                Button("Clear sign-in on this device", role: .destructive) { confirmClear = true }
            } label: { Image(systemName: "ellipsis.circle").frame(width: 44, height: 44) }
                .accessibilityLabel("App settings")
        }.font(.title3).foregroundStyle(.white).padding(.horizontal, 6).background(Color(brand.primary))
    }

    @ViewBuilder private var sectionActions: some View {
        Button("Reload section") { browser.retry() }
        Button("Open section in Safari") { openURL(safariURL()) }
    }

    private func openFromPush() {
        // Keep it until someone is signed in, then open it or drop it.
        guard app.profile.push.enabled, !app.lock.isLocked, let payload = push.opened,
              let session = app.session, session.isValid() else { return }
        let identity = session.identity
        push.opened = nil
        if let path = PushMessage.destination(in: payload, profile: app.profile, identity: identity) { browser.open(path) }
    }
}

/// Shows exactly what would be shared. Nothing leaves the phone otherwise.
@MainActor
public struct DiagnosticsScreen: View {
    @Environment(\.dismiss) private var dismiss
    private let report: String
    public init(app: AppFoundation) {
        report = app.log.report(app: app.profile.name, version: AppVersion.full,
                                system: "\(UIDevice.current.systemName) \(UIDevice.current.systemVersion), \(UIDevice.current.model)")
    }
    public var body: some View {
        NavigationStack {
            ScrollView { Text(report).font(.footnote.monospaced()).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding() }
                .navigationTitle("Problem report").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
                    ToolbarItem(placement: .primaryAction) { ShareLink(item: report) }
                }
        }
    }
}
#endif
