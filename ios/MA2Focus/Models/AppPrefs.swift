import Foundation
import UIKit

enum OrientationMode: String, CaseIterable, Identifiable {
    case auto
    case landscape
    case portrait

    var id: String { rawValue }

    var label: String {
        switch self {
        case .auto: return "Auto"
        case .landscape: return "Landscape"
        case .portrait: return "Portrait"
        }
    }

    var interfaceMask: UIInterfaceOrientationMask {
        switch self {
        case .auto:
            return UIDevice.current.userInterfaceIdiom == .pad ? .all : .allButUpsideDown
        case .landscape:
            return .landscape
        case .portrait:
            return .portrait
        }
    }
}

struct SavedServer: Codable, Identifiable, Equatable {
    var id: String { url }
    let url: String
    let label: String
    let lastConnectedMs: Int64
}

enum HapticStrength: String, CaseIterable, Identifiable {
    case off
    case light
    case medium
    case rigid

    var id: String { rawValue }

    var label: String {
        switch self {
        case .off: return "Off"
        case .light: return "Light (Recommended)"
        case .medium: return "Medium"
        case .rigid: return "Rigid (Strong)"
        }
    }

    var tickStyle: UIImpactFeedbackGenerator.FeedbackStyle? {
        switch self {
        case .off: return nil
        case .light: return .light
        case .medium: return .medium
        case .rigid: return .rigid
        }
    }

    var tickIntensity: CGFloat {
        switch self {
        case .off: return 0
        case .light: return 0.55
        case .medium: return 0.72
        case .rigid: return 0.85
        }
    }

    var tapStyle: UIImpactFeedbackGenerator.FeedbackStyle? {
        switch self {
        case .off: return nil
        case .light: return .medium
        case .medium: return .medium
        case .rigid: return .heavy
        }
    }

    var tapIntensity: CGFloat {
        switch self {
        case .off: return 0
        case .light: return 0.65
        case .medium: return 0.8
        case .rigid: return 0.9
        }
    }
}

final class AppPrefs: ObservableObject {
    private enum Keys {
        static let lastURL = "last_server_url"
        static let recentServers = "recent_servers_json"
        static let autoConnect = "auto_connect"
        static let keepAwake = "keep_screen_awake"
        static let showMenuButton = "show_menu_button"
        static let orientation = "orientation_mode"
        static let hapticStrength = "haptic_strength"
    }

    private let defaults = UserDefaults.standard
    private let maxRecent = 6

    @Published var lastServerURL: String? {
        didSet { defaults.set(lastServerURL, forKey: Keys.lastURL) }
    }

    @Published var autoConnect: Bool {
        didSet { defaults.set(autoConnect, forKey: Keys.autoConnect) }
    }

    @Published var keepScreenAwake: Bool {
        didSet { defaults.set(keepScreenAwake, forKey: Keys.keepAwake) }
    }

    @Published var showMenuButton: Bool {
        didSet { defaults.set(showMenuButton, forKey: Keys.showMenuButton) }
    }

    @Published var orientationMode: OrientationMode {
        didSet { defaults.set(orientationMode.rawValue, forKey: Keys.orientation) }
    }

    @Published var hapticStrength: HapticStrength {
        didSet { defaults.set(hapticStrength.rawValue, forKey: Keys.hapticStrength) }
    }

    @Published private(set) var recentServers: [SavedServer] = []

    init() {
        self.lastServerURL = defaults.string(forKey: Keys.lastURL)
        self.autoConnect = defaults.object(forKey: Keys.autoConnect) as? Bool ?? true
        self.keepScreenAwake = defaults.object(forKey: Keys.keepAwake) as? Bool ?? true
        // Default OFF on iPhone/iPad: hold 2 fingers anywhere to open the console menu cleanly.
        self.showMenuButton = defaults.object(forKey: Keys.showMenuButton) as? Bool ?? false
        let rawOrientation = defaults.string(forKey: Keys.orientation) ?? OrientationMode.auto.rawValue
        self.orientationMode = OrientationMode(rawValue: rawOrientation) ?? .auto
        let rawHaptic = defaults.string(forKey: Keys.hapticStrength) ?? HapticStrength.light.rawValue
        self.hapticStrength = HapticStrength(rawValue: rawHaptic) ?? .light
        self.recentServers = loadRecentServers()
    }

    func recordConnectedServer(url: String, label: String? = nil) {
        guard let normalized = ServerURLUtils.normalize(url) else { return }
        let resolvedLabel = (label?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false)
            ? label!.trimmingCharacters(in: .whitespacesAndNewlines)
            : (recentServers.first(where: { $0.url == normalized })?.label ?? ServerURLUtils.displayHost(normalized))

        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        var updated = [SavedServer(url: normalized, label: resolvedLabel, lastConnectedMs: nowMs)]
        updated.append(contentsOf: recentServers.filter { $0.url != normalized })
        recentServers = Array(updated.prefix(maxRecent))
        lastServerURL = normalized
        saveRecentServers(recentServers)
    }

    func removeRecentServer(url: String) {
        recentServers.removeAll { $0.url == url }
        if lastServerURL == url {
            lastServerURL = recentServers.first?.url
        }
        saveRecentServers(recentServers)
    }

    private func loadRecentServers() -> [SavedServer] {
        guard let data = defaults.data(forKey: Keys.recentServers) else { return [] }
        return (try? JSONDecoder().decode([SavedServer].self, from: data)) ?? []
    }

    private func saveRecentServers(_ list: [SavedServer]) {
        guard let data = try? JSONEncoder().encode(list) else { return }
        defaults.set(data, forKey: Keys.recentServers)
    }
}
