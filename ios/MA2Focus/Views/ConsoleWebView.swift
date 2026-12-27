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
                Color(red: 15/255, green: 15/255, blue: 15/255)
                    .ignoresSafeArea()

                ConsoleWebView(
                    serverURL: serverURL,
                    reloadTrigger: reloadTrigger,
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
        }
        .statusBar(hidden: true)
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

struct ConsoleWebView: UIViewRepresentable {
    let serverURL: String
    let reloadTrigger: UUID
    let onStateChange: (Bool, String?) -> Void
    let onOpenMenu: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(serverURL: serverURL, onStateChange: onStateChange, onOpenMenu: onOpenMenu)
    }

    func makeUIView(context: Context) -> WKWebView {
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
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 15/255, green: 15/255, blue: 15/255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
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
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        if context.coordinator.lastReloadTrigger != reloadTrigger {
            context.coordinator.lastReloadTrigger = reloadTrigger
            context.coordinator.loadInitial(in: uiView)
        }
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "ma2Haptics")
        uiView.stopLoading()
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler, UIGestureRecognizerDelegate {
        private let serverURL: String
        private let serverHost: String?
        private let onStateChange: (Bool, String?) -> Void
        private let onOpenMenu: () -> Void
        private let lightGen = UIImpactFeedbackGenerator(style: .light)
        private let tapGen = UIImpactFeedbackGenerator(style: .medium)
        private var lastTickAt: TimeInterval = 0
        var lastReloadTrigger: UUID?

        init(
            serverURL: String,
            onStateChange: @escaping (Bool, String?) -> Void,
            onOpenMenu: @escaping () -> Void
        ) {
            self.serverURL = serverURL
            self.serverHost = ServerURLUtils.extractHost(serverURL)
            self.onStateChange = onStateChange
            self.onOpenMenu = onOpenMenu
            super.init()
            lightGen.prepare()
            tapGen.prepare()
        }

        @objc func handleTwoFingerHold(_ gesture: UILongPressGestureRecognizer) {
            guard gesture.state == .began else { return }
            tapGen.impactOccurred(intensity: 0.9)
            tapGen.prepare()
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
                let now = ProcessInfo.processInfo.systemUptime
                guard now - lastTickAt >= 0.035 else { return }
                lastTickAt = now
                lightGen.impactOccurred(intensity: 0.75)
                lightGen.prepare()
            } else if kind == "tap" {
                tapGen.impactOccurred(intensity: 1.0)
                tapGen.prepare()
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
