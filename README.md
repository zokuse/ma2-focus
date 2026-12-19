# Virtual grandMA2 Console

Web-based TouchOSC-style virtual console and focus surface for **grandMA2** over **Telnet** (`port 30000`), built with **Vite + React 19 + Node.js**.

## Scripts

- `npm run dev` — Start Vite dev server on `http://localhost:3000` (`--host` enabled for iPad/mobile on LAN) with `/api/telnet` middleware
- `npm run build` — Build production bundle into `dist/`
- `npm start` — Run standalone Node production server (`server.mjs`)
- `npm run lint` — Run ESLint
- `npm run typecheck` — Run TypeScript check (`tsc --noEmit`)
- `npm test` — Run unit and TCP integration tests (`tests/*.test.mjs`)
