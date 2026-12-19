import net from "node:net";
import { parseMa2TelnetOutput, stripTelnetIac } from "./telnet-protocol.ts";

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
  lastError: string | null;
}

export interface ConnectTelnetInput {
  host: string;
  port: number;
  username?: string;
  password?: string;
  timeoutMs?: number;
}

export interface ExecTelnetResult {
  ok: boolean;
  status: "EXECUTED" | "BLOCKED" | "ERROR";
  command: string;
  replyLine: string;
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
  lastError: string | null;
  queue: Promise<unknown>;
  dataListeners: Set<(chunk: string) => void>;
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
      lastError: null,
      queue: Promise.resolve(),
      dataListeners: new Set(),
    };
  }
  return globalForTelnet.__ma2TelnetSession;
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
    lastError: s.lastError,
  };
}

export function disconnectTelnet(): TelnetSessionStatus {
  const s = getSession();
  if (s.socket) {
    try {
      s.socket.destroy();
    } catch {
      // ignore destroy errors
    }
    s.socket = null;
  }
  s.state = "disconnected";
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

    const finish = (timedOut: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      if (settleTimer) clearTimeout(settleTimer);
      session.dataListeners.delete(onChunk);
      resolve({ text: buffer, timedOut });
    };

    const onChunk = (text: string) => {
      buffer += text;
      // Match MA2Client.js: prompt readiness detected by '>'
      if (buffer.includes(">")) {
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => finish(false), 30);
      }
    };

    const hardTimer = setTimeout(() => finish(true), timeoutMs);
    session.dataListeners.add(onChunk);
    socket.write(`${cmd}\r\n`);
  });
}

export async function connectTelnet(
  input: ConnectTelnetInput,
): Promise<TelnetSessionStatus> {
  const host = input.host.trim() || "127.0.0.1";
  const port = Number.isFinite(input.port) && input.port > 0 ? input.port : 30000;
  const username = (input.username ?? "").trim();
  const password = input.password ?? "";
  const timeoutMs = input.timeoutMs ?? 5000;

  if (/["';\\]/.test(username) || /["';\\]/.test(password)) {
    const s = getSession();
    s.state = "failed";
    s.lastError = "Username/password tidak boleh mengandung tanda kutip, titik koma, atau backslash.";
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
    let connectResolved = false;
    let initialBanner = "";

    const failConnect = (reason: string) => {
      if (connectResolved) return;
      connectResolved = true;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      session.socket = null;
      session.state = "failed";
      session.lastError = reason;
      resolve(getTelnetStatus());
    };

    socket.setTimeout(timeoutMs);

    socket.once("timeout", () => {
      failConnect(
        `Connection timed out contacting ${host}:${port}. Pastikan grandMA2 berjalan dan Telnet aktif.`,
      );
    });

    socket.once("error", (err: NodeJS.ErrnoException) => {
      let msg = err.message;
      if (err.code === "ECONNREFUSED") {
        msg = `Connection refused (${host}:${port}) — grandMA2 tidak berjalan atau fitur Telnet dimatikan.`;
      } else if (err.code === "EHOSTUNREACH" || err.code === "ENETUNREACH") {
        msg = `No route to host (${host}) — cek kabel LAN / Wi-Fi / subnet.`;
      }
      if (!connectResolved) {
        failConnect(msg);
      } else {
        session.state = "disconnected";
        session.lastError = msg;
        session.socket = null;
      }
    });

    socket.on("close", () => {
      if (!connectResolved) {
        failConnect(
          `Koneksi Telnet ke ${host}:${port} ditutup sebelum handshake selesai.`,
        );
      }
      if (session.socket === socket) {
        session.socket = null;
        if (session.state === "connected") {
          session.state = "disconnected";
        }
      }
    });

    socket.on("data", (chunk: Buffer) => {
      const text = stripTelnetIac(chunk);
      if (!text) return;
      if (!connectResolved) {
        initialBanner += text;
      }
      for (const listener of session.dataListeners) {
        listener(text);
      }
    });

    socket.connect(port, host, async () => {
      socket.setTimeout(0);
      session.socket = socket;

      // Match MA2Client.js handshake: wait briefly for banner, login, then SelectDrive 1
      await new Promise((r) => setTimeout(r, 200));

      const bannerParsed = parseMa2TelnetOutput(initialBanner);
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
      const luaParsed = parseMa2TelnetOutput(luaProbe.text, "Lua 'local v=1'");
      session.luaAllowed = !luaParsed.errorLine;

      session.state = "connected";
      session.lastError = null;
      connectResolved = true;
      resolve(getTelnetStatus());
    });
  });
}

export function execTelnetCommand(
  command: string,
  timeoutMs = 3000,
): Promise<ExecTelnetResult> {
  const session = getSession();
  const run = async (): Promise<ExecTelnetResult> => {
    const start = Date.now();
    const cmd = command.trim().replace(/[\r\n]/g, " ");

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

    if (parsed.isSetupBlocked) {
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
      rawOutput: parsed.cleanText,
      latencyMs,
      prompt: session.prompt,
    };
  };

  const next = session.queue.then(run, run);
  session.queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
