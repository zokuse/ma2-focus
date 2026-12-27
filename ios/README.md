# MA2 Focus — iOS Companion Skeleton

Skeleton aplikasi companion iOS (SwiftUI + `WKWebView`) yang mirror arsitektur versi Android (`android/`), siap dibahas kebutuhannya dan bisa di-build jadi **unsigned `.ipa`** lewat GitHub Actions (`macos-latest`) tanpa perlu Mac.

## Struktur

- `project.yml` — spesifikasi XcodeGen (tanpa file `.pbxproj` manual yang rawan konflik).
- `MA2Focus/MA2FocusApp.swift` — entry point SwiftUI + orientation lock helper.
- `MA2Focus/Info.plist` — izin `NSLocalNetworkUsageDescription` & `NSAllowsLocalNetworking` / `NSAllowsArbitraryLoads` untuk akses HTTP LAN server (`http://2.0.0.15:3000`).
- `MA2Focus/Models/AppPrefs.swift` — simpan URL terakhir, recent servers, auto-connect, keep screen awake, floating menu pill, dan orientation mode (`UserDefaults`).
- `MA2Focus/Models/ServerDiscovery.swift` — auto-discovery UDP `VMA2_DISCOVER_V1` (port `30001`, identik dengan `server/lan-discovery.mjs`) + probe `GET /api/telnet`.
- `MA2Focus/Views/ConnectView.swift` — layar awal dark theme (scan LAN, input manual, recent servers).
- `MA2Focus/Views/ConsoleWebView.swift` — fullscreen `WKWebView` + bridge **`window.MA2Haptics.tick()` / `.tap()`** ke **Taptic Engine** (`UIImpactFeedbackGenerator`), auto-reconnect overlay, **long-press 2 jari** untuk buka menu, dan opsional draggable menu pill.
- `MA2Focus/Views/SettingsSheet.swift` — settings lokal device.

## Cara Build Unsigned `.ipa` (tanpa Mac)

1. Buka tab **Actions** di GitHub repo → pilih workflow **Build iOS IPA (Unsigned)**.
2. Klik **Run workflow** (`workflow_dispatch`).
3. Download artifact **`MA2-Focus-unsigned-ipa`**, lalu sideload via **Sideloadly / AltStore / SideStore** atau re-sign pakai Apple Developer account.

> Catatan: di workflow macOS, `public/favicon.png` otomatis di-resize ke `1024x1024` sebagai `icon-1024.png` memakai `sips`.

## Spesifikasi Saat Ini

- **Target:** Universal **iPhone & iPad** (`TARGETED_DEVICE_FAMILY = 1,2`, iOS 15.0+).
- **Tanpa QR Scanner** (zero camera permission, ukuran IPA minimal).
- **Menu gesture:** long-press **2 jari** (`0.55s`) di mana saja untuk buka menu (`Reload`, `Settings`, `Switch Server`) + hint otomatis 3 detik saat connect pertama kali. Floating menu pill tetap bisa diaktifkan di Settings kalau mau.
- **iPad polish:** semua 4 orientasi di mode Auto (termasuk upside-down buat posisi cas), layout `ConnectView` lebih lega (`maxWidth: 620`), `SettingsSheet` full stack modal, dan auto-recover kalau `WKWebView` renderer di-reclaim OS.
