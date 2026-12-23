# MA2 Focus

Mobile & tablet **FOH focus remote** for **grandMA2** over **Telnet** (`port 30000`) with passive **Art-Net DMX feedback** (`UDP 6454`), standalone Windows tray server, and signed Android companion APK.

## Project Structure

- `src/` — React 19 + TypeScript + Tailwind 4 web console (`Layout View`, `Pos Maker`, `Pos Presets`, `Encoder & Groups`)
- `server.mjs` & `server/` — Zero-dependency Node HTTP server, Telnet API + showfile cache, LAN discovery (`UDP 30001`), and passive Art-Net listener (`UDP 6454`)
- `desktop/` — Windows portable tray server wrapper (`Vma2Tray.cs` → `desktop/dist/MA2-Focus-Server.exe`)
- `android/` — Kotlin WebView companion app with native haptics & LAN auto-discovery (`android/dist/MA2-Focus-v1.2.0.apk`)
- `tests/` — Unit & integration tests (`node --test`)

## Scripts

- `npm run dev` — Start Vite dev server on `http://localhost:3000` (`--host`)
- `npm run build` — Build production web bundle into `dist/`
- `npm start` — Run standalone Node server (`server.mjs`)
- `npm run build:exe` — Bundle & compile standalone `desktop/dist/MA2-Focus-Server.exe`
- `npm run build:apk` — Build signed release APK into `android/dist/` (requires JDK 17 + Android SDK)
- `npm run build:apk:debug` — Build debug APK
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run lint` — Run ESLint
- `npm test` — Run all tests (`tests/*.test.mjs`)

## Notes

- Keep `android/release.jks` and `android/keystore.properties` private (gitignored).
- App version in `package.json` is the single source of truth for the web app and Android APK (`versionName` / `versionCode`).
