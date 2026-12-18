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

function collectUntil(
  session: InternalTelnetSession,
  predicate: (accumulated: string) => boolean,
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve) => {
    let buffer = "";
    let settled = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      if (settleTimer) clearTimeout(settleTimer);
      session.dataListeners.delete(onChunk);
      resolve(buffer);
    };

    const onChunk = (text: string) => {
      buffer += text;
      if (predicate(buffer)) {
        if (settleTimer) clearTimeout(settleTimer);
        // Short 25ms coalesce window for trailing lines after prompt
        settleTimer = setTimeout(finish, 25);
      }
    };

    const hardTimer = setTimeout(finish, timeoutMs);
    session.dataListeners.add(onChunk);
  });
}

export async function connectTelnet(
  input: ConnectTelnetInput,
): Promise<TelnetSessionStatus> {
  const host = input.host.trim() || "127.0.0.1";
  const port = Number.isFinite(input.port) && input.port > 0 ? input.port : 30000;
  const username = (input.username ?? "").trim();
  const password = input.password ?? "";
  const timeoutMs = input.timeoutMs ?? 4000;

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
        `Timeout menghubungi ${host}:${port}. Pastikan grandMA2 menyala dan Remote Command Line Telnet aktif.`,
      );
    });

    socket.once("error", (err) => {
      if (!connectResolved) {
        failConnect(
          `Gagal koneksi ke ${host}:${port}: ${err.message}`,
        );
      } else {
        session.state = "disconnected";
        session.lastError = err.message;
        session.socket = null;
      }
    });

    socket.on("close", () => {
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
      for (const listener of session.dataListeners) {
        listener(text);
      }
    });

    socket.connect(port, host, async () => {
      socket.setTimeout(0);
      session.socket = socket;

      const bannerRaw = await collectUntil(
        session,
        (buf) => {
          const parsed = parseMa2TelnetOutput(buf);
          return parsed.needsLogin || Boolean(parsed.prompt);
        },
        1500,
      );

      const banner = parseMa2TelnetOutput(bannerRaw);

      if (banner.needsLogin) {
        if (!username) {
          failConnect(
            "grandMA2 meminta login. Isi Username (contoh: administrator) dan Password (contoh: admin).",
          );
          return;
        }

        const loginCmd = password
          ? `login "${username}" "${password}"`
          : `login "${username}"`;

        const waitLogin = collectUntil(
          session,
          (buf) => {
            const p = parseMa2TelnetOutput(buf, loginCmd);
            return Boolean(p.prompt) || Boolean(p.errorLine) || p.needsLogin;
          },
          2000,
        );
        socket.write(`${loginCmd}\r\n`);
        const loginReplyRaw = await waitLogin;
        const loginReply = parseMa2TelnetOutput(loginReplyRaw, loginCmd);

        if (
          loginReply.errorLine ||
          (loginReply.needsLogin && !loginReply.prompt)
        ) {
          failConnect(
            loginReply.errorLine ??
              `Login Telnet ditolak oleh ${host}:${port}. Cek username/password.`,
          );
          return;
        }

        if (loginReply.prompt) {
          session.prompt = loginReply.prompt;
        }
      } else if (banner.prompt) {
        session.prompt = banner.prompt;
      }

      session.state = "connected";
      session.lastError = null;
      connectResolved = true;
      resolve(getTelnetStatus());
    });
  });
}

export function execTelnetCommand(
  command: string,
  timeoutMs = 1500,
): Promise<ExecTelnetResult> {
  const session = getSession();
  const run = async (): Promise<ExecTelnetResult> => {
    const start = Date.now();
    const cmd = command.trim();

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
          "Klik Hubungkan di panel koneksi Telnet terlebih dahulu.",
        latencyMs: Math.max(1, Date.now() - start),
        prompt: session.prompt,
      };
    }

    const waiter = collectUntil(
      session,
      (buf) => {
        const parsed = parseMa2TelnetOutput(buf, cmd);
        return Boolean(parsed.prompt) || Boolean(parsed.errorLine);
      },
      timeoutMs,
    );

    socket.write(`${cmd}\r\n`);
    const rawReply = await waiter;
    const latencyMs = Math.max(1, Date.now() - start);
    const parsed = parseMa2TelnetOutput(rawReply, cmd);

    if (parsed.prompt) {
      session.prompt = parsed.prompt;
    }

    if (parsed.errorLine) {
      return {
        ok: false,
        status: "ERROR",
        command: cmd,
        replyLine: parsed.errorLine,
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
