import SwiftUI
import UIKit
import WebKit

struct ConsoleScreen: View {
    let serverURL: String
    @ObservedObject var prefs: AppPrefs
    let onSwitchServer: () -> Void

    @State private var isLoading = true
    @State private var errorReason: String?
    @State private var reconnectStatus = "Waiting for server…"
    @State private var reloadTrigger = UUID()
    @State private var showMenuSheet = false
    @State private var showSettings = false
    @State private var showGestureHint = false
    @State private var didShowGestureHint = false
    @State private var pillPosition = CGPoint(x: 56, y: 54)

    var body: some View {
        GeometryReader { geo in
            ZStack {
                Color.black
                    .ignoresSafeArea()

                ConsoleWebView(
                    serverURL: serverURL,
                    reloadTrigger: reloadTrigger,
                    hapticStrength: prefs.hapticStrength,
                    onStateChange: { loading, error in
                        isLoading = loading
                        errorReason = error
                        if let error = error {
                            reconnectStatus = error
                        } else if !loading && !prefs.showMenuButton && !didShowGestureHint {
                            didShowGestureHint = true
                            showGestureHint = true
                            DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) {
                                withAnimation(.easeOut(duration: 0.35)) {
                                    showGestureHint = false
                                }
                            }
                        }
                    },
                    onOpenMenu: {
                        showMenuSheet = true
                    }
                )
                .ignoresSafeArea()

                if showGestureHint && !prefs.showMenuButton && errorReason == nil {
                    VStack {
                        Spacer()
                        Text("Hold 2 fingers for menu")
                            .font(.caption.weight(.medium))
                            .foregroundColor(.white.opacity(0.92))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(Capsule().fill(Color.black.opacity(0.76)))
                            .overlay(Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1))
                            .padding(.bottom, 26)
                    }
                    .allowsHitTesting(false)
                    .transition(.opacity)
                }

                if isLoading && errorReason == nil {
                    Color.black.opacity(0.65)
                        .ignoresSafeArea()
                    VStack(spacing: 12) {
                        ProgressView()
                            .progressViewStyle(CircularProgressViewStyle(tint: Color(red: 253/255, green: 216/255, blue: 53/255)))
                        Text("Connecting to \(ServerURLUtils.displayHost(serverURL))…")
                            .font(.system(.caption, design: .monospaced))
                            .foregroundColor(.white.opacity(0.85))
                    }
                }

                if errorReason != nil {
                    reconnectOverlay
                }

                if prefs.showMenuButton {
                    floatingMenuPill(in: geo.size)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .ignoresSafeArea()
        .statusBar(hidden: true)
        .modifier(HideHomeIndicatorModifier())
        .confirmationDialog(
            ServerURLUtils.displayHost(serverURL),
            isPresented: $showMenuSheet,
            titleVisibility: .visible
        ) {
            Button("Reload") { reload() }
            Button("Settings") { showSettings = true }
            Button("Switch Server") { onSwitchServer() }
            Button("Close", role: .cancel) {}
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet(prefs: prefs)
        }
        .task(id: errorReason != nil) {
            guard errorReason != nil else { return }
            while !Task.isCancelled && errorReason != nil {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                if Task.isCancelled || errorReason == nil { break }
                let probe = await ServerDiscovery.probeServer(serverURL, timeout: 1.8)
                await MainActor.run {
                    switch probe {
                    case .online:
                        reconnectStatus = "Server restored! Reloading…"
                        reload()
                    case .authRequired(let msg):
                        reconnectStatus = msg
                    case .offline(let reason):
                        reconnectStatus = "Waiting for server (\(reason))…"
                    }
                }
            }
        }
    }

    private var reconnectOverlay: some View {
        ZStack {
            Color.black.opacity(0.88).ignoresSafeArea()
            VStack(spacing: 14) {
                Circle()
                    .fill(Color.red)
                    .frame(width: 12, height: 12)
                Text("Connection Lost")
                    .font(.headline.bold())
                    .foregroundColor(.white)
                Text(ServerURLUtils.displayHost(serverURL))
                    .font(.system(.subheadline, design: .monospaced))
                    .foregroundColor(Color(red: 253/255, green: 216/255, blue: 53/255))
                Text(reconnectStatus)
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 28)

                HStack(spacing: 12) {
                    Button("Retry Now") { reload() }
                        .font(.subheadline.bold())
                        .foregroundColor(.black)
                        .padding(.horizontal, 18)
                        .frame(height: 40)
                        .background(RoundedRectangle(cornerRadius: 8).fill(Color(red: 253/255, green: 216/255, blue: 53/255)))

                    Button("Switch Server") { onSwitchServer() }
                        .font(.subheadline.bold())
                        .foregroundColor(.white)
                        .padding(.horizontal, 18)
                        .frame(height: 40)
                        .background(RoundedRectangle(cornerRadius: 8).fill(Color(red: 30/255, green: 30/255, blue: 30/255)))
                        .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color(red: 58/255, green: 58/255, blue: 62/255), lineWidth: 1))
                }
                .padding(.top, 4)
            }
        }
    }

    private func floatingMenuPill(in size: CGSize) -> some View {
        Button {
            showMenuSheet = true
        } label: {
            HStack(spacing: 6) {
                Circle()
                    .fill(errorReason != nil ? Color.red : (isLoading ? Color.orange : Color.green))
                    .frame(width: 7, height: 7)
                Image(systemName: "line.3.horizontal")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(.white.opacity(0.9))
            }
            .padding(.horizontal, 11)
            .frame(height: 32)
            .background(Capsule().fill(Color.black.opacity(0.72)))
            .overlay(Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1))
        }
        .position(
            x: min(max(36, pillPosition.x), max(36, size.width - 36)),
            y: min(max(30, pillPosition.y), max(30, size.height - 30))
        )
        .gesture(
            DragGesture()
                .onChanged { value in
                    pillPosition = value.location
                }
        )
    }

    private func reload() {
        errorReason = nil
        isLoading = true
        reloadTrigger = UUID()
    }
}

private struct HideHomeIndicatorModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 16.0, *) {
            content.persistentSystemOverlays(.hidden)
        } else {
            content
        }
    }
}

final class FullScreenWebViewController: UIViewController {
    let webView: WKWebView

    init(webView: WKWebView) {
        self.webView = webView
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
    }

    override func viewWillTransition(
        to size: CGSize,
        with coordinator: UIViewControllerTransitionCoordinator
    ) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: { _ in
            self.view.setNeedsLayout()
            self.view.layoutIfNeeded()
        }, completion: { _ in
            // Force WKWebView to recompute CSS dvh/safe-area metrics after iOS rotation.
            self.webView.evaluateJavaScript("window.dispatchEvent(new Event('resize'));", completionHandler: nil)
        })
    }
}

struct ConsoleWebView: UIViewControllerRepresentable {
    let serverURL: String
    let reloadTrigger: UUID
    let hapticStrength: HapticStrength
    let onStateChange: (Bool, String?) -> Void
    let onOpenMenu: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            serverURL: serverURL,
            hapticStrength: hapticStrength,
            onStateChange: onStateChange,
            onOpenMenu: onOpenMenu
        )
    }

    func makeUIViewController(context: Context) -> FullScreenWebViewController {
        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "ma2Haptics")

        // Bridge window.MA2Haptics.tick()/tap() used by src/components/virtual-console/ma2-widgets.tsx
        let bridgeScript = """
        (function() {
          window.MA2Haptics = {
            tick: function() {
              try { window.webkit.messageHandlers.ma2Haptics.postMessage("tick"); } catch (e) {}
            },
            tap: function() {
              try { window.webkit.messageHandlers.ma2Haptics.postMessage("tap"); } catch (e) {}
            }
          };
        })();
        """
        contentController.addUserScript(
            WKUserScript(source: bridgeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.preferences.javaScriptCanOpenWindowsAutomatically = false

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = true
        webView.backgroundColor = .black
        webView.underPageBackgroundColor = .black
        webView.scrollView.backgroundColor = .black
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.automaticallyAdjustsScrollIndicatorInsets = false
        webView.scrollView.contentInset = .zero
        webView.scrollView.scrollIndicatorInsets = .zero
        webView.allowsBackForwardNavigationGestures = false

        // Two-finger long press opens the console menu cleanly without interfering with
        // single-finger encoder drags or button holds.
        let twoFingerHold = UILongPressGestureRecognizer(
            target: context.coordinator,
            action: #selector(Coordinator.handleTwoFingerHold(_:))
        )
        twoFingerHold.numberOfTouchesRequired = 2
        twoFingerHold.minimumPressDuration = 0.55
        twoFingerHold.cancelsTouchesInView = false
        twoFingerHold.delegate = context.coordinator
        webView.addGestureRecognizer(twoFingerHold)

        context.coordinator.loadInitial(in: webView)
        return FullScreenWebViewController(webView: webView)
    }

    func updateUIViewController(_ uiViewController: FullScreenWebViewController, context: Context) {
        context.coordinator.updateHapticStrength(hapticStrength)
        if context.coordinator.lastReloadTrigger != reloadTrigger {
            context.coordinator.lastReloadTrigger = reloadTrigger
            context.coordinator.loadInitial(in: uiViewController.webView)
        }
    }

    static func dismantleUIViewController(_ uiViewController: FullScreenWebViewController, coordinator: Coordinator) {
        uiViewController.webView.configuration.userContentController.removeScriptMessageHandler(forName: "ma2Haptics")
        uiViewController.webView.stopLoading()
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler, UIGestureRecognizerDelegate {
        private let serverURL: String
        private let serverHost: String?
        private let onStateChange: (Bool, String?) -> Void
        private let onOpenMenu: () -> Void
        private var hapticStrength: HapticStrength
        private var tickGen: UIImpactFeedbackGenerator?
        private var tapGen: UIImpactFeedbackGenerator?
        private var lastTickAt: TimeInterval = 0
        var lastReloadTrigger: UUID?

        init(
            serverURL: String,
            hapticStrength: HapticStrength,
            onStateChange: @escaping (Bool, String?) -> Void,
            onOpenMenu: @escaping () -> Void
        ) {
            self.serverURL = serverURL
            self.serverHost = ServerURLUtils.extractHost(serverURL)
            self.hapticStrength = hapticStrength
            self.onStateChange = onStateChange
            self.onOpenMenu = onOpenMenu
            super.init()
            rebuildGenerators()
        }

        func updateHapticStrength(_ next: HapticStrength) {
            guard next != hapticStrength else { return }
            hapticStrength = next
            rebuildGenerators()
        }

        private func rebuildGenerators() {
            if let ts = hapticStrength.tickStyle {
                let g = UIImpactFeedbackGenerator(style: ts)
                g.prepare()
                tickGen = g
            } else {
                tickGen = nil
            }
            if let taps = hapticStrength.tapStyle {
                let g = UIImpactFeedbackGenerator(style: taps)
                g.prepare()
                tapGen = g
            } else {
                tapGen = nil
            }
        }

        @objc func handleTwoFingerHold(_ gesture: UILongPressGestureRecognizer) {
            guard gesture.state == .began else { return }
            if let g = tapGen ?? (hapticStrength == .off ? nil : UIImpactFeedbackGenerator(style: .medium)) {
                g.impactOccurred(intensity: hapticStrength == .off ? 0 : hapticStrength.tapIntensity)
                g.prepare()
            }
            DispatchQueue.main.async {
                self.onOpenMenu()
            }
        }

        func gestureRecognizer(
            _ gestureRecognizer: UIGestureRecognizer,
            shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
        ) -> Bool {
            true
        }

        func loadInitial(in webView: WKWebView) {
            guard let url = URL(string: serverURL) else {
                onStateChange(false, "Invalid server URL")
                return
            }
            webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10))
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "ma2Haptics", let kind = message.body as? String else { return }
            if kind == "tick" {
                guard let gen = tickGen else { return }
                let now = ProcessInfo.processInfo.systemUptime
                guard now - lastTickAt >= 0.045 else { return }
                lastTickAt = now
                gen.impactOccurred(intensity: hapticStrength.tickIntensity)
                gen.prepare()
            } else if kind == "tap" {
                guard let gen = tapGen else { return }
                gen.impactOccurred(intensity: hapticStrength.tapIntensity)
                gen.prepare()
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }
            let scheme = url.scheme?.lowercased() ?? ""
            guard scheme == "http" || scheme == "https" else {
                decisionHandler(.cancel)
                return
            }
            if let serverHost = serverHost, url.host?.lowercased() == serverHost {
                decisionHandler(.allow)
            } else {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
            }
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            onStateChange(true, nil)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            onStateChange(false, nil)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            let nsErr = error as NSError
            if nsErr.code == NSURLErrorCancelled { return }
            onStateChange(false, error.localizedDescription)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let nsErr = error as NSError
            if nsErr.code == NSURLErrorCancelled { return }
            onStateChange(false, error.localizedDescription)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            // Auto-recover if iOS/iPadOS reclaims the WebView renderer process in the background.
            loadInitial(in: webView)
        }
    }
}
