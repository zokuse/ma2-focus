import SwiftUI

struct ConnectView: View {
    @ObservedObject var prefs: AppPrefs
    let skipAutoConnect: Bool
    let onConnect: (String, String?) -> Void

    @State private var manualAddress = ""
    @State private var discovered: [DiscoveredServer] = []
    @State private var isScanning = false
    @State private var isProbing = false
    @State private var statusMessage: String?
    @State private var isErrorStatus = false
    @State private var showSettings = false
    @State private var didAttemptAutoConnect = false

    private let accent = Color(red: 253/255, green: 216/255, blue: 53/255)   // #FDD835
    private let bg = Color(red: 15/255, green: 15/255, blue: 15/255)         // #0F0F0F
    private let surface = Color(red: 30/255, green: 30/255, blue: 30/255)    // #1E1E1E
    private let border = Color(red: 51/255, green: 51/255, blue: 51/255)     // #333333

    var body: some View {
        NavigationView {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    headerView

                    if let msg = statusMessage {
                        Text(msg)
                            .font(.footnote)
                            .foregroundColor(isErrorStatus ? Color.red.opacity(0.95) : accent)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                RoundedRectangle(cornerRadius: 8)
                                    .fill(isErrorStatus ? Color.red.opacity(0.12) : accent.opacity(0.12))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 8)
                                            .stroke(isErrorStatus ? Color.red.opacity(0.35) : accent.opacity(0.35), lineWidth: 1)
                                    )
                            )
                    }

                    manualConnectCard
                    discoveredCard

                    if !prefs.recentServers.isEmpty {
                        recentCard
                    }
                }
                .padding(UIDevice.current.userInterfaceIdiom == .pad ? 32 : 20)
                .frame(maxWidth: UIDevice.current.userInterfaceIdiom == .pad ? 620 : 540)
                .frame(maxWidth: .infinity)
            }
            .background(bg.ignoresSafeArea())
            .navigationBarHidden(true)
        }
        .navigationViewStyle(StackNavigationViewStyle())
        .sheet(isPresented: $showSettings) {
            SettingsSheet(prefs: prefs)
        }
        .onAppear {
            if manualAddress.isEmpty, let last = prefs.lastServerURL {
                manualAddress = ServerURLUtils.displayHost(last)
            }
            if !didAttemptAutoConnect {
                didAttemptAutoConnect = true
                if !skipAutoConnect, prefs.autoConnect, let last = prefs.lastServerURL {
                    Task {
                        let result = await ServerDiscovery.probeServer(last, timeout: 1.8)
                        if case .online = result {
                            onConnect(last, nil)
                            return
                        }
                        await scanLAN()
                    }
                } else {
                    Task { await scanLAN() }
                }
            }
        }
    }

    private var headerView: some View {
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text("MA2")
                        .font(.title2.bold())
                        .foregroundColor(.white)
                    Text("Focus")
                        .font(.title2.bold())
                        .foregroundColor(accent)
                }
                Text("iOS Companion · iPhone & iPad")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
            Spacer()
            Button {
                showSettings = true
            } label: {
                Image(systemName: "gearshape.fill")
                    .font(.system(size: 16))
                    .foregroundColor(.white.opacity(0.85))
                    .frame(width: 36, height: 36)
                    .background(RoundedRectangle(cornerRadius: 8).fill(surface))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(border, lineWidth: 1))
            }
        }
    }

    private var manualConnectCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("SERVER ADDRESS")
                .font(.caption2.bold())
                .foregroundColor(.secondary)
                .tracking(0.8)

            HStack(spacing: 10) {
                TextField("2.0.0.15:3000", text: $manualAddress)
                    .font(.system(.subheadline, design: .monospaced))
                    .autocapitalization(.none)
                    .disableAutocorrection(true)
                    .keyboardType(.URL)
                    .padding(.horizontal, 12)
                    .frame(height: 44)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color(red: 17/255, green: 17/255, blue: 17/255)))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(border, lineWidth: 1))
                    .onSubmit { connect(to: manualAddress, label: nil) }

                Button {
                    connect(to: manualAddress, label: nil)
                } label: {
                    if isProbing {
                        ProgressView()
                            .progressViewStyle(CircularProgressViewStyle(tint: .black))
                            .frame(width: 92, height: 44)
                    } else {
                        Text("Connect")
                            .font(.subheadline.bold())
                            .foregroundColor(.black)
                            .frame(width: 92, height: 44)
                    }
                }
                .background(RoundedRectangle(cornerRadius: 8).fill(accent))
                .disabled(isProbing)
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 10).fill(surface))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(border, lineWidth: 1))
    }

    private var discoveredCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("DISCOVERED ON LAN")
                    .font(.caption2.bold())
                    .foregroundColor(.secondary)
                    .tracking(0.8)
                Spacer()
                Button {
                    Task { await scanLAN() }
                } label: {
                    HStack(spacing: 6) {
                        if isScanning {
                            ProgressView()
                                .scaleEffect(0.75)
                        } else {
                            Image(systemName: "arrow.clockwise")
                                .font(.caption.bold())
                        }
                        Text(isScanning ? "Scanning…" : "Scan")
                            .font(.caption.bold())
                    }
                    .foregroundColor(accent)
                }
                .disabled(isScanning)
            }

            if discovered.isEmpty {
                Text(isScanning ? "Looking for MA2 Focus Server on UDP 30001…" : "No servers found yet. Ensure iPhone/iPad is on the same Wi-Fi.")
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .padding(.vertical, 6)
            } else {
                VStack(spacing: 8) {
                    ForEach(discovered) { server in
                        Button {
                            connect(to: server.url, label: server.name)
                        } label: {
                            HStack {
                                Circle()
                                    .fill(Color.green)
                                    .frame(width: 8, height: 8)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(server.name)
                                        .font(.subheadline.bold())
                                        .foregroundColor(.white)
                                    Text(ServerURLUtils.displayHost(server.url))
                                        .font(.system(.caption, design: .monospaced))
                                        .foregroundColor(.secondary)
                                }
                                Spacer()
                                if server.authRequired {
                                    Text("TOKEN")
                                        .font(.caption2.bold())
                                        .foregroundColor(accent)
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 3)
                                        .background(RoundedRectangle(cornerRadius: 4).fill(accent.opacity(0.15)))
                                }
                                Image(systemName: "chevron.right")
                                    .font(.caption.bold())
                                    .foregroundColor(.secondary)
                            }
                            .padding(12)
                            .background(RoundedRectangle(cornerRadius: 8).fill(Color(red: 22/255, green: 22/255, blue: 22/255)))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(border, lineWidth: 1))
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 10).fill(surface))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(border, lineWidth: 1))
    }

    private var recentCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("RECENT")
                .font(.caption2.bold())
                .foregroundColor(.secondary)
                .tracking(0.8)

            VStack(spacing: 8) {
                ForEach(prefs.recentServers) { server in
                    HStack {
                        Button {
                            connect(to: server.url, label: server.label)
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(server.label)
                                    .font(.subheadline.weight(.medium))
                                    .foregroundColor(.white)
                                Text(ServerURLUtils.displayHost(server.url))
                                    .font(.system(.caption, design: .monospaced))
                                    .foregroundColor(.secondary)
                            }
                            Spacer()
                        }
                        Button {
                            prefs.removeRecentServer(url: server.url)
                        } label: {
                            Image(systemName: "xmark")
                                .font(.caption.bold())
                                .foregroundColor(.secondary)
                                .padding(8)
                        }
                    }
                    .padding(.leading, 12)
                    .padding(.vertical, 6)
                    .padding(.trailing, 4)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color(red: 22/255, green: 22/255, blue: 22/255)))
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(border, lineWidth: 1))
                }
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 10).fill(surface))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(border, lineWidth: 1))
    }

    @MainActor
    private func scanLAN() async {
        guard !isScanning else { return }
        isScanning = true
        let found = await ServerDiscovery.discoverServers()
        discovered = found
        isScanning = false
    }

    private func connect(to raw: String, label: String?) {
        guard let normalized = ServerURLUtils.normalize(raw) else {
            statusMessage = "Invalid server URL. Example: 2.0.0.15:3000"
            isErrorStatus = true
            return
        }
        statusMessage = nil
        isErrorStatus = false
        isProbing = true
        Task { @MainActor in
            let result = await ServerDiscovery.probeServer(normalized)
            isProbing = false
            switch result {
            case .online:
                onConnect(normalized, label)
            case .authRequired(let msg):
                statusMessage = msg
                isErrorStatus = true
            case .offline(let reason):
                statusMessage = "Unable to reach \(ServerURLUtils.displayHost(normalized)): \(reason)"
                isErrorStatus = true
            }
        }
    }
}
