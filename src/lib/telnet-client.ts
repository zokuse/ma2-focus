import net from "node:net";
import {
  cleanTelnetText,
  endsWithMa2Prompt,
  parseMa2TelnetOutput,
  TelnetIacStripper,
} from "./telnet-protocol.ts";

export type RealTelnetState =
  | "connected"
  | "disconnected"
  | "reconnecting"
  | "failed";

export interface TelnetSessionStatus {
  state: RealTelnetState;
  host: string;
  port: number;
  username: string;
  prompt: string;
  luaAllowed: boolean;
  ma2Version: string | null;
  lastError: string | null;
}

export interface ConnectTelnetInput {
  host: string;
  port: number;
  username?: string;
  password?: string;
  timeoutMs?: number;
}

export interface ExecTelnetOptions {
  timeoutMs?: number;
  allowSetupPrompt?: boolean;
}
export interface ExecTelnetResult {
  ok: boolean;
  status: "EXECUTED" | "BLOCKED" | "ERROR";
  command: string;
  replyLine: string;
  warningLine?: string;
  rawOutput?: string;
  errorMessage?: string;
  latencyMs: number;
  prompt: string;
}

interface InternalTelnetSession {
  socket: net.Socket | null;
  state: RealTelnetState;
  host: string;
  port: number;
  username: string;
  prompt: string;
  luaAllowed: boolean;
  ma2Version: string | null;
  lastError: string | null;
  queue: Promise<unknown>;
  dataListeners: Set<(chunk: string) => void>;
  cancelPendingConnect: ((reason: string) => void) | null;
}

const globalForTelnet = globalThis as typeof globalThis & {
  __ma2TelnetSession?: InternalTelnetSession;
};

function getSession(): InternalTelnetSession {
  if (!globalForTelnet.__ma2TelnetSession) {
    globalForTelnet.__ma2TelnetSession = {
      socket: null,
      state: "disconnected",
      host: "127.0.0.1",
      port: 30000,
      username: "administrator",
      prompt: "[Fixture]>",
      luaAllowed: true,
      ma2Version: null,
      lastError: null,
      queue: Promise.resolve(),
      dataListeners: new Set(),
      cancelPendingConnect: null,
    };
  }
  return globalForTelnet.__ma2TelnetSession;
}

/**
 * Validate a Telnet host as a safe IPv4/IPv6 literal or DNS hostname.
 */
export function validateTelnetHost(rawHost: string): string | null {
  // Reject control chars BEFORE trimming so trailing \r\n cannot slip through
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f/\\?#@]/.test(rawHost)) return null;
  const host = rawHost.trim();
  if (!host || host.length > 253 || /\s/.test(host)) return null;
  if (net.isIP(host) !== 0) return host;
  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(host)) return host;
  return null;
}

/**
 * Validate a TCP port as an integer in [1, 65535].
 */
export function validateTelnetPort(rawPort: unknown): number | null {
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
}

export function getTelnetStatus(): TelnetSessionStatus {
  const s = getSession();
  const isAlive = Boolean(s.socket && !s.socket.destroyed && s.socket.writable);
  return {
    state: isAlive ? s.state : s.state === "failed" ? "failed" : "disconnected",
    host: s.host,
    port: s.port,
    username: s.username,
    prompt: s.prompt,
    luaAllowed: s.luaAllowed,
    ma2Version: s.ma2Version,
    lastError: s.lastError,
  };
}

export function disconnectTelnet(): TelnetSessionStatus {
  const s = getSession();
  if (s.cancelPendingConnect) {
    const cancel = s.cancelPendingConnect;
    s.cancelPendingConnect = null;
    cancel("Koneksi Telnet dibatalkan.");
  }
  if (s.socket) {
    try {
      s.socket.destroy();
    } catch {
      // ignore destroy errors
    }
    s.socket = null;
  }
  s.state = "disconnected";
  s.ma2Version = null;
  s.lastError = null;
  s.dataListeners.clear();
  return getTelnetStatus();
}

function sendRawCommandAndCollect(
  session: InternalTelnetSession,
  socket: net.Socket,
  cmd: string,
  timeoutMs: number,
): Promise<{ text: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let buffer = "";
    let settled = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (timedOut: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      if (settleTimer) clearTimeout(settleTimer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      session.dataListeners.delete(onChunk);
      socket.removeListener("close", onClose);
      resolve({ text: buffer, timedOut });
    };

    const onClose = () => finish(true);

    const onChunk = (text: string) => {
      buffer += text;
      // Prefer strict grandMA2 trailing prompt match (`[Fixture]>`, `EditSetup/Layers 4 >`)
      // so fixture/cue names containing `>` do not prematurely truncate multi-line responses.
      const cleanBuf = cleanTelnetText(buffer);
      if (endsWithMa2Prompt(cleanBuf)) {
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => finish(false), 30);
      } else if (/(^|\n)[^\n]*>\s*$/.test(cleanBuf)) {
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => finish(false), 180);
      }
    };

    const hardTimer = setTimeout(() => finish(true), timeoutMs);
    session.dataListeners.add(onChunk);
    socket.once("close", onClose);

    try {
      if (socket.destroyed || !socket.writable) {
        finish(true);
        return;
      }
      socket.write(`${cmd}\r\n`, (err) => {
        if (err) {
          finish(true);
        }
      });
    } catch {
      finish(true);
    }
  });
}

export async function connectTelnet(
  input: ConnectTelnetInput,
): Promise<TelnetSessionStatus> {
  const hostRaw = (input.host ?? "127.0.0.1").trim() || "127.0.0.1";
  const host = validateTelnetHost(hostRaw);
  const port = validateTelnetPort(input.port ?? 30000);
  const username = (input.username ?? "").trim();
  const password = input.password ?? "";
  const timeoutMs = input.timeoutMs ?? 5000;

  if (!host) {
    const s = getSession();
    s.state = "failed";
    s.lastError = "Host / IP grandMA2 tidak valid.";
    return getTelnetStatus();
  }

  if (port === null) {
    const s = getSession();
    s.state = "failed";
    s.lastError = "Port Telnet harus berupa angka bulat antara 1 dan 65535.";
    return getTelnetStatus();
  }

  // Block quotes, semicolons, backslashes, and ALL ASCII control characters
  // (including \r, \n, \0) to prevent Telnet line/command injection on login.
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f"';\\]/.test(username) || /[\x00-\x1f\x7f"';\\]/.test(password)) {
    const s = getSession();
    s.state = "failed";
    s.lastError =
      "Username/password tidak boleh mengandung tanda kutip, titik koma, backslash, atau karakter kontrol.";
    return getTelnetStatus();
  }

  disconnectTelnet();

  const session = getSession();
  session.host = host;
  session.port = port;
  session.username = username;
  session.state = "reconnecting";
  session.lastError = null;

  return new Promise((resolve) => {
    const socket = new net.Socket();
    const iacStripper = new TelnetIacStripper();
    let connectResolved = false;
    let initialBanner = "";

    const failConnect = (reason: string, finalState: RealTelnetState = "failed") => {
      if (connectResolved) return;
      connectResolved = true;
      if (session.cancelPendingConnect === cancelHandler) {
        session.cancelPendingConnect = null;
      }
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      if (session.socket === socket) {
        session.socket = null;
      }
      session.state = finalState;
      session.lastError = finalState === "disconnected" ? null : reason;
      resolve(getTelnetStatus());
    };

    const cancelHandler = (reason: string) => {
      failConnect(reason, "disconnected");
    };
    session.cancelPendingConnect = cancelHandler;

    socket.setTimeout(timeoutMs);

    socket.once("timeout", () => {
      failConnect(
        `Connection timed out contacting ${host}:${port}. Pastikan grandMA2 berjalan dan Telnet aktif.`,
      );
    });

    // Use `.on` (not `.once`) so a subsequent socket error never crashes Node.
    socket.on("error", (err: NodeJS.ErrnoException) => {
      let msg = err.message;
      if (err.code === "ECONNREFUSED") {
        msg = `Connection refused (${host}:${port}) — grandMA2 tidak berjalan atau fitur Telnet dimatikan.`;
      } else if (err.code === "EHOSTUNREACH" || err.code === "ENETUNREACH") {
        msg = `No route to host (${host}) — cek kabel LAN / Wi-Fi / subnet.`;
      }
      if (!connectResolved) {
        failConnect(msg);
      } else if (session.socket === socket) {
        session.state = "disconnected";
        session.lastError = msg;
        session.socket = null;
      }
    });

    socket.on("close", () => {
      if (!connectResolved) {
        failConnect("Koneksi Telnet ditutup sebelum handshake selesai.");
        return;
      }
      if (session.socket === socket) {
        session.socket = null;
        if (session.state === "connected") {
          session.state = "disconnected";
        }
      }
    });

    socket.on("data", (chunk: Buffer) => {
      const text = iacStripper.process(chunk);
      if (!text) return;
      if (!connectResolved) {
        initialBanner += text;
      }
      for (const listener of session.dataListeners) {
        listener(text);
      }
    });

    socket.connect(port, host, async () => {
      try {
        socket.setTimeout(0);
        socket.setKeepAlive(true, 15_000);
        session.socket = socket;

        // Match MA2Client.js handshake: wait briefly for banner, login, then SelectDrive 1
        await new Promise((r) => setTimeout(r, 200));
        if (connectResolved || socket.destroyed) {
          failConnect("Koneksi Telnet terputus saat handshake.");
          return;
        }

        const bannerParsed = parseMa2TelnetOutput(initialBanner);
        // Extract running grandMA2 version from banner (e.g. "grandMA2 3.9.60.50" -> "3.9.60")
        const verMatch = initialBanner.match(/grandMA2\s+(?:onPC\s+)?(\d+\.\d+\.\d+)/i);
        if (verMatch) {
          session.ma2Version = verMatch[1];
        }
        if (bannerParsed.remoteDisabled) {
          failConnect(
            "Remote commandline disabled — aktifkan Telnet di Setup › Console › Global Settings › Remotes.",
          );
          return;
        }

        if (username) {
          const loginCmd = `login "${username}" "${password}"`;
          const loginRes = await sendRawCommandAndCollect(
            session,
            socket,
            loginCmd,
            3000,
          );
          if (connectResolved || socket.destroyed) {
            failConnect("Koneksi Telnet terputus saat login.");
            return;
          }
          const loginParsed = parseMa2TelnetOutput(loginRes.text, loginCmd);

          if (loginParsed.remoteDisabled) {
            failConnect(
              "Remote commandline disabled — aktifkan Telnet Login di grandMA2 Setup.",
            );
            return;
          }
          if (loginParsed.isGuestLogin) {
            failConnect(
              "Login sebagai guest ditolak untuk kontrol penuh. Gunakan user administrator.",
            );
            return;
          }
          if (
            loginParsed.errorLine ||
            (loginParsed.needsLogin && !loginParsed.hasPrompt)
          ) {
            failConnect(
              loginParsed.errorLine ??
                `Login Telnet ditolak oleh ${host}:${port}. Cek username & password.`,
            );
            return;
          }
        }

        // SelectDrive 1 confirms live prompt & prepares internal drive for XML Export
        const driveRes = await sendRawCommandAndCollect(
          session,
          socket,
          "SelectDrive 1",
          2500,
        );
        if (connectResolved || socket.destroyed) {
          failConnect("Koneksi Telnet terputus saat inisialisasi prompt.");
          return;
        }
        const driveParsed = parseMa2TelnetOutput(driveRes.text, "SelectDrive 1");

        if (!driveParsed.hasPrompt) {
          failConnect(
            "GrandMA2 tidak merespons prompt CLI. Pastikan jendela Setup / Patch ditutup.",
          );
          return;
        }

        if (driveParsed.isSetupBlocked) {
          failConnect(
            "GrandMA2 sedang berada di menu Setup / Patch. Tutup Setup terlebih dahulu agar perintah remote bisa masuk.",
          );
          return;
        }

        if (driveParsed.prompt) {
          session.prompt = driveParsed.prompt;
        }

        // Probe Lua rights cleanly (read-only)
        const luaProbe = await sendRawCommandAndCollect(
          session,
          socket,
          "Lua 'local v=1'",
          1200,
        );
        if (connectResolved || socket.destroyed) {
          failConnect("Koneksi Telnet terputus saat pemeriksaan Lua.");
          return;
        }
        const luaParsed = parseMa2TelnetOutput(luaProbe.text, "Lua 'local v=1'");
        session.luaAllowed = !luaProbe.timedOut && !luaParsed.errorLine;

        // Also grab version from `Version` if banner didn't include it
        if (!session.ma2Version) {
          const verRes = await sendRawCommandAndCollect(
            session,
            socket,
            "Version",
            1200,
          );
          if (!connectResolved && !socket.destroyed) {
            const vm = verRes.text.match(/(\d+\.\d+\.\d+)(?:\.\d+)?/);
            if (vm) {
              session.ma2Version = vm[1];
            }
          }
        }

        session.state = "connected";
        session.lastError = null;
        if (session.cancelPendingConnect === cancelHandler) {
          session.cancelPendingConnect = null;
        }
        connectResolved = true;
        resolve(getTelnetStatus());
      } catch (err) {
        failConnect(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat handshake Telnet.",
        );
      }
    });
  });
}

async function execImmediate(
  session: InternalTelnetSession,
  command: string,
  timeoutMsOrOpts: number | ExecTelnetOptions = 3000,
): Promise<ExecTelnetResult> {
  const timeoutMs =
    typeof timeoutMsOrOpts === "number"
      ? timeoutMsOrOpts
      : (timeoutMsOrOpts.timeoutMs ?? 3000);
  const allowSetupPrompt =
    typeof timeoutMsOrOpts === "object"
      ? Boolean(timeoutMsOrOpts.allowSetupPrompt)
      : false;
  const start = Date.now();
  // eslint-disable-next-line no-control-regex
  const cmd = command.trim().replace(/[\x00-\x1f\x7f]/g, " ");

  if (!cmd) {
    return {
      ok: false,
      status: "ERROR",
      command: "",
      replyLine: "Perintah kosong.",
      errorMessage: "Perintah Telnet tidak boleh kosong.",
      latencyMs: 0,
      prompt: session.prompt,
    };
  }

  const socket = session.socket;
  if (
    session.state !== "connected" ||
    !socket ||
    socket.destroyed ||
    !socket.writable
  ) {
    session.state = "disconnected";
    return {
      ok: false,
      status: "BLOCKED",
      command: cmd,
      replyLine: "Sesi Telnet belum terhubung ke grandMA2.",
      errorMessage:
        session.lastError ??
        "Klik Simulasi / Hubungkan di bar atas untuk membuka koneksi Telnet.",
      latencyMs: Math.max(1, Date.now() - start),
      prompt: session.prompt,
    };
  }

  const { text, timedOut } = await sendRawCommandAndCollect(
    session,
    socket,
    cmd,
    timeoutMs,
  );
  const latencyMs = Math.max(1, Date.now() - start);
  const parsed = parseMa2TelnetOutput(text, cmd);

  if (parsed.prompt) {
    session.prompt = parsed.prompt;
  }

  if (parsed.isSetupBlocked && !allowSetupPrompt) {
    return {
      ok: false,
      status: "ERROR",
      command: cmd,
      replyLine: "Console sedang di menu Setup / Patch.",
      errorMessage:
        "GrandMA2 sedang di menu Setup / Patch yang memblokir perintah remote.",
      rawOutput: parsed.cleanText,
      latencyMs,
      prompt: session.prompt,
    };
  }

  if (timedOut && !parsed.hasPrompt) {
    return {
      ok: false,
      status: "ERROR",
      command: cmd,
      replyLine: `Timeout (${timeoutMs}ms) menunggu balasan grandMA2.`,
      errorMessage: `Perintah timeout (${timeoutMs}ms). Pastikan menu Setup/Patch tertutup.`,
      rawOutput: parsed.cleanText,
      latencyMs,
      prompt: session.prompt,
    };
  }

  if (parsed.errorLine) {
    return {
      ok: false,
      status: "ERROR",
      command: cmd,
      replyLine: parsed.errorLine,
      warningLine: parsed.warningLine ?? undefined,
      rawOutput: parsed.cleanText,
      errorMessage: parsed.errorLine,
      latencyMs,
      prompt: session.prompt,
    };
  }

  return {
    ok: true,
    status: "EXECUTED",
    command: cmd,
    replyLine: parsed.replyLine,
    warningLine: parsed.warningLine ?? undefined,
    rawOutput: parsed.cleanText,
    latencyMs,
    prompt: session.prompt,
  };
}

export function execTelnetCommand(
  command: string,
  timeoutMsOrOpts: number | ExecTelnetOptions = 3000,
): Promise<ExecTelnetResult> {
  const session = getSession();
  const next = session.queue.then(
    () => execImmediate(session, command, timeoutMsOrOpts),
    () => execImmediate(session, command, timeoutMsOrOpts),
  );
  session.queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/**
 * Run a multi-command sequence (such as CD EditSetup -> CD Layers -> Export -> CD Root)
 * exclusively on the Telnet queue so concurrent UI clicks cannot interleave mid-sequence.
 */
export function runTelnetTransaction<T>(
  fn: (
    exec: (
      command: string,
      timeoutMsOrOpts?: number | ExecTelnetOptions,
    ) => Promise<ExecTelnetResult>,
  ) => Promise<T>,
): Promise<T> {
  const session = getSession();
  const run = () =>
    fn((cmd, timeoutMsOrOpts) => execImmediate(session, cmd, timeoutMsOrOpts));
  const next = session.queue.then(run, run);
  session.queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
