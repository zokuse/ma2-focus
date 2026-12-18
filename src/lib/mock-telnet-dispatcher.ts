import type {
  MockConnectionProfile,
  TelnetConnectionState,
} from "@/lib/connection-status";
import type { PlainLanguageError } from "@/lib/plain-error-messages";

export interface ValueScaleConfig {
  min: number;
  max: number;
  decimals?: number;
}

export interface MockDispatchRequest {
  connectionState: TelnetConnectionState;
  profile: MockConnectionProfile;
  controlKey: string;
  controlName: string;
  command?: string;
  rawValue: number;
  valueScale?: ValueScaleConfig;
  simulateConsoleError?: boolean;
  translateError?: (rawError: string) => PlainLanguageError;
}

export interface MockDispatchResponse {
  ok: boolean;
  status: "EXECUTED" | "BLOCKED" | "ERROR" | "UNMAPPED";
  command: string;
  replyLine: string;
  errorMessage?: string;
  plainError?: PlainLanguageError;
  latencyMs: number;
  prompt: string;
}

export function scaleControlValue(
  normalizedValue: number,
  scale: ValueScaleConfig = { min: 0, max: 100, decimals: 0 },
): number {
  const clamped = Math.max(0, Math.min(1, normalizedValue));
  const scaled = scale.min + clamped * (scale.max - scale.min);
  const factor = 10 ** (scale.decimals ?? 0);
  return Math.round(scaled * factor) / factor;
}

export async function dispatchMockTelnetCommand(
  req: MockDispatchRequest,
): Promise<MockDispatchResponse> {
  const start = Date.now();
  const cmd = req.command?.trim();

  if (!cmd) {
    return {
      ok: true,
      status: "UNMAPPED",
      command: `[Lokal UI] ${req.controlName}`,
      replyLine: "Aksi lokal UI dijalankan (belum ada mapping Telnet).",
      latencyMs: Math.max(1, Date.now() - start),
      prompt: req.profile.prompt,
    };
  }

  if (req.connectionState !== "connected") {
    const rawDetail = `Sesi Telnet ke ${req.profile.host}:${req.profile.port} berstatus "${req.connectionState}".`;
    const plainError = req.translateError?.(req.connectionState);
    return {
      ok: false,
      status: "BLOCKED",
      command: cmd,
      replyLine: rawDetail,
      errorMessage: plainError
        ? `${plainError.title}: ${plainError.explanation}`
        : "Koneksi Telnet belum siap. Hubungkan sesi terlebih dahulu sebelum mengirim perintah.",
      plainError,
      latencyMs: Math.max(1, Date.now() - start),
      prompt: req.profile.prompt,
    };
  }

  // Simulate realistic short local-LAN Telnet round-trip
  await new Promise((resolve) => setTimeout(resolve, 12));
  const latencyMs = Math.max(8, Date.now() - start);

  if (req.simulateConsoleError) {
    const errorMsg = `Error #14: OBJECT DOES NOT EXIST (${cmd})`;
    const plainError = req.translateError?.(errorMsg);
    return {
      ok: false,
      status: "ERROR",
      command: cmd,
      replyLine: errorMsg,
      errorMessage: plainError
        ? `${plainError.title}: ${plainError.explanation}`
        : "grandMA2 menolak perintah: objek atau executor tidak ditemukan di show aktif.",
      plainError,
      latencyMs,
      prompt: req.profile.prompt,
    };
  }

  return {
    ok: true,
    status: "EXECUTED",
    command: cmd,
    replyLine: `Executing : ${cmd}`,
    latencyMs,
    prompt: req.profile.prompt,
  };
}
