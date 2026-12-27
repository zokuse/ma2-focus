import SwiftUI
import UIKit

final class AppDelegate: NSObject, UIApplicationDelegate {
    static var orientationLock: UIInterfaceOrientationMask = .allButUpsideDown {
        didSet {
            if #available(iOS 16.0, *) {
                for scene in UIApplication.shared.connectedScenes {
                    guard let windowScene = scene as? UIWindowScene else { continue }
                    windowScene.requestGeometryUpdate(.iOS(interfaceOrientations: orientationLock))
                    windowScene.windows.first?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
                }
            } else {
                UIViewController.attemptRotationToDeviceOrientation()
            }
        }
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        Self.orientationLock
    }
}

@main
struct MA2FocusApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var prefs = AppPrefs()
    @State private var activeServerURL: String?
    @State private var skipAutoConnect = false

    var body: some Scene {
        WindowGroup {
            Group {
                if let serverURL = activeServerURL {
                    ConsoleScreen(
                        serverURL: serverURL,
                        prefs: prefs,
                        onSwitchServer: {
                            skipAutoConnect = true
                            activeServerURL = nil
                        }
                    )
                } else {
                    ConnectView(
                        prefs: prefs,
                        skipAutoConnect: skipAutoConnect,
                        onConnect: { url, label in
                            prefs.recordConnectedServer(url: url, label: label)
                            activeServerURL = url
                        }
                    )
                }
            }
            .preferredColorScheme(.dark)
            .onAppear {
                AppDelegate.orientationLock = prefs.orientationMode.interfaceMask
                UIApplication.shared.isIdleTimerDisabled = prefs.keepScreenAwake
            }
            .onChange(of: prefs.orientationMode) { newMode in
                AppDelegate.orientationLock = newMode.interfaceMask
            }
            .onChange(of: prefs.keepScreenAwake) { awake in
                UIApplication.shared.isIdleTimerDisabled = awake
            }
        }
    }
}
