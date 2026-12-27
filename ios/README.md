# MA2 Focus — iOS Companion Skeleton

Skeleton aplikasi companion iOS (SwiftUI + `WKWebView`) yang mirror arsitektur versi Android (`android/`), siap dibahas kebutuhannya dan bisa di-build jadi **unsigned `.ipa`** lewat GitHub Actions (`macos-latest`) tanpa perlu Mac.

## Struktur

- `project.yml` — spesifikasi XcodeGen (tanpa file `.pbxproj` manual yang rawan konflik).
- `MA2Focus/MA2FocusApp.swift` — entry point SwiftUI + orientation lock helper.
- `MA2Focus/Info.plist` — izin `NSLocalNetworkUsageDescription` & `NSAllowsLocalNetworking` / `NSAllowsArbitraryLoads` untuk akses HTTP LAN server (`http://2.0.0.15:3000`).
- `MA2Focus/Models/AppPrefs.swift` — simpan URL terakhir, recent servers, auto-connect, keep screen awake, floating menu pill, dan orientation mode (`UserDefaults`).
- `MA2Focus/Models/ServerDiscovery.swift` — auto-discovery UDP `VMA2_DISCOVER_V1` (port `30001`, identik dengan `server/lan-discovery.mjs`) + probe `GET /api/telnet`.
- `MA2Focus/Views/ConnectView.swift` — layar awal dark theme (scan LAN, input manual, recent servers).
- `MA2Focus/Views/ConsoleWebView.swift` — fullscreen `WKWebView` + bridge **`window.MA2Haptics.tick()` / `.tap()`** ke **Taptic Engine** (`UIImpactFeedbackGenerator`), auto-reconnect overlay, dan draggable menu pill.
- `MA2Focus/Views/SettingsSheet.swift` — settings lokal device.

## Cara Build Unsigned `.ipa` (tanpa Mac)

1. Buka tab **Actions** di GitHub repo → pilih workflow **Build iOS IPA (Unsigned)**.
2. Klik **Run workflow** (`workflow_dispatch`).
3. Download artifact **`MA2-Focus-unsigned-ipa`**, lalu sideload via **Sideloadly / AltStore / SideStore** atau re-sign pakai Apple Developer account.

> Catatan: di workflow macOS, `public/favicon.png` otomatis di-resize ke `1024x1024` sebagai `icon-1024.png` memakai `sips`.

## TODO / Bahan Diskusi Selanjutnya

- QR scanner bawaan di layar `ConnectView` (biar langsung scan QR dari `MA2-Focus-Server.exe`).
- Input `VMA2_API_TOKEN` kalau server mengaktifkan token auth (`401`).
- Cek perilaku safe-area / notch / Dynamic Island & keyboard di iPhone vs iPad.
- Opsi auto-sign Ad Hoc / distribusi TestFlight kalau nanti pakai Apple Developer account.
