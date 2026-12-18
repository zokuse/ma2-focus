export type TelnetConnectionState =
  | "connected"
  | "disconnected"
  | "reconnecting"
  | "failed";

export interface MockConnectionProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  showName: string;
  prompt: string;
}

export const MOCK_CONNECTION_PROFILES: MockConnectionProfile[] = [
  {
    id: "foh-main",
    name: "FOH grandMA2 Full-Size",
    host: "192.168.10.21",
    port: 30000,
    username: "administrator",
    showName: "MainShow_2026.show",
    prompt: "[Fixture]>",
  },
  {
    id: "onpc-local",
    name: "grandMA2 onPC Lokal",
    host: "127.0.0.1",
    port: 30000,
    username: "administrator",
    showName: "Preprogramming.show",
    prompt: "[Channel]>",
  },
];

export interface ConnectionStatusMeta {
  state: TelnetConnectionState;
  label: string;
  headline: string;
  detail: string;
  canSendCommands: boolean;
  tone: "emerald" | "neutral" | "amber" | "red";
}

export function getConnectionStatusMeta(
  state: TelnetConnectionState,
  profile: MockConnectionProfile,
  retryAttempt = 2,
): ConnectionStatusMeta {
  switch (state) {
    case "connected":
      return {
        state,
        label: "Terhubung",
        headline: `Terhubung ke ${profile.name} (${profile.host}:${profile.port})`,
        detail: `Sesi Telnet aktif · Show: ${profile.showName} · Prompt: ${profile.prompt}`,
        canSendCommands: true,
        tone: "emerald",
      };
    case "disconnected":
      return {
        state,
        label: "Terputus",
        headline: `Koneksi ke ${profile.host}:${profile.port} terputus`,
        detail:
          "Pengiriman perintah ke grandMA2 ditahan hingga sesi Telnet dihubungkan kembali.",
        canSendCommands: false,
        tone: "neutral",
      };
    case "reconnecting":
      return {
        state,
        label: "Mencoba Ulang",
        headline: `Sedang mencoba menghubungkan ulang ke ${profile.host}:${profile.port} (percobaan #${retryAttempt})…`,
        detail:
          "Koneksi Telnet sempat putus. Sistem sedang mencoba reconnect otomatis.",
        canSendCommands: false,
        tone: "amber",
      };
    case "failed":
      return {
        state,
        label: "Gagal",
        headline: `Gagal terhubung ke ${profile.host}:${profile.port}`,
        detail:
          "Periksa alamat IP, pastikan port Telnet 30000 aktif di grandMA2, dan cek kredensial login.",
        canSendCommands: false,
        tone: "red",
      };
  }
}

export interface CommandDispatchResult {
  allowed: boolean;
  status: "EXECUTED" | "BLOCKED" | "UNMAPPED";
  message: string;
}

export function evaluateControlDispatch(
  connectionState: TelnetConnectionState,
  telnetCommand?: string,
): CommandDispatchResult {
  if (!telnetCommand) {
    return {
      allowed: true,
      status: "UNMAPPED",
      message: "Kontrol lokal UI dijalankan (belum dipetakan ke perintah Telnet).",
    };
  }

  if (connectionState !== "connected") {
    return {
      allowed: false,
      status: "BLOCKED",
      message: `Perintah "${telnetCommand}" dibatalkan: koneksi Telnet berstatus ${connectionState}.`,
    };
  }

  return {
    allowed: true,
    status: "EXECUTED",
    message: `Executing : ${telnetCommand}`,
  };
}
