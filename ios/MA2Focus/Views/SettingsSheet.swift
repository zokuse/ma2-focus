import SwiftUI

struct SettingsSheet: View {
    @ObservedObject var prefs: AppPrefs
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationView {
            Form {
                Section(header: Text("Connection")) {
                    Toggle("Auto-Connect Last Server", isOn: $prefs.autoConnect)
                }

                Section(header: Text("Display & Controls")) {
                    Toggle("Keep Screen Awake", isOn: $prefs.keepScreenAwake)
                    Toggle("Show Floating Menu Pill", isOn: $prefs.showMenuButton)
                    Picker("Orientation", selection: $prefs.orientationMode) {
                        ForEach(OrientationMode.allCases) { mode in
                            Text(mode.label).tag(mode)
                        }
                    }
                }

                Section(footer: Text("Note: Keep the floating menu pill enabled to access Reload, Settings, or Switch Server quickly.")) {
                    EmptyView()
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                        .foregroundColor(Color(red: 253/255, green: 216/255, blue: 53/255))
                }
            }
        }
        .preferredColorScheme(.dark)
    }
}
