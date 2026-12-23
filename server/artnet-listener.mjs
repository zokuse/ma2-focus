/* global console, Buffer, setInterval, clearInterval */
import dgram from "node:dgram";

export const ARTNET_PORT = 6454;
export const ARTNET_OPCODE_DMX = 0x5000;
const ARTNET_HEADER = Buffer.from([0x41, 0x72, 0x74, 0x2d, 0x4e, 0x65, 0x74, 0x00]); // "Art-Net\0"
const STREAM_INTERVAL_MS = 66; // ~15 FPS throttled updates for smooth mobile performance
const ACTIVE_TIMEOUT_MS = 3000;
const KEEPALIVE_MS = 5000;

/**
 * Parses a raw UDP Art-Net ArtDmx (OpCode 0x5000) packet.
 * Returns null if the packet is not a valid ArtDmx frame.
 */
export function parseArtDmxPacket(buf) {
  if (!buf || buf.length < 18) return null;
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== ARTNET_HEADER[i]) return null;
  }
  const opCode = buf[8] | (buf[9] << 8); // Little-endian
  if (opCode !== ARTNET_OPCODE_DMX) return null;
  const protVer = (buf[10] << 8) | buf[11]; // Big-endian
  if (protVer < 14) return null;

  const subUni = buf[14];
  const net = buf[15] & 0x7f;
  const universe = (net << 8) | subUni; // 0-indexed Art-Net universe

  const declaredLen = (buf[16] << 8) | buf[17]; // Big-endian
  const available = Math.min(512, buf.length - 18, declaredLen > 0 ? declaredLen : buf.length - 18);
  if (available <= 0) return null;

  return {
    universe,
    data: buf.subarray(18, 18 + available),
  };
}

/**
 * Starts a passive UDP Art-Net listener and exposes a throttled SSE stream
 * endpoint (`GET /api/dmx/stream`) for real-time fixture feedback on clients.
 * Never throws on port conflict; logs a warning and degrades cleanly.
 */
export function startArtNetListener({
  port = ARTNET_PORT,
  bindHost = "0.0.0.0",
  logger = console,
} = {}) {
  const universes = new Map(); // universe (0-indexed) -> Uint8Array(512)
  const dirtyUniverses = new Set();
  const clients = new Set();
  let lastPacketMs = 0;
  let lastHeartbeatMs = 0;
  let dmxPacketCount = 0;
  let pollPacketCount = 0;
  let loggedPollOnlyHint = false;

  const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });

  socket.on("error", (err) => {
    logger?.warn?.(
      `[ARTNET] UDP port ${port} unavailable (${err.message}); live DMX feedback disabled.`,
    );
    try {
      socket.close();
    } catch {
      // ignore close errors
    }
  });

  socket.on("message", (msg, rinfo) => {
    if (msg && msg.length >= 10 && msg[0] === 0x41 && msg[1] === 0x72 && msg[2] === 0x74) {
      const op = msg[8] | (msg[9] << 8);
      if (op === 0x2000) {
        pollPacketCount++;
        if (!loggedPollOnlyHint && dmxPacketCount === 0 && pollPacketCount >= 2) {
          loggedPollOnlyHint = true;
          logger?.log?.(
            `[ARTNET] Seeing ArtPoll from ${rinfo.address} but no ArtDmx (0x5000) yet. Set grandMA2 Art-Net Output to OutputBroadcast (and verify Output Active / parameters unlocked).`,
          );
        }
      }
    }
    const parsed = parseArtDmxPacket(msg);
    if (!parsed) return;
    dmxPacketCount++;
    let buf = universes.get(parsed.universe);
    if (!buf) {
      buf = new Uint8Array(512);
      universes.set(parsed.universe, buf);
    }
    let changed = false;
    const len = parsed.data.length;
    for (let i = 0; i < len; i++) {
      if (buf[i] !== parsed.data[i]) {
        buf[i] = parsed.data[i];
        changed = true;
      }
    }
    lastPacketMs = Date.now();
    if (changed) {
      dirtyUniverses.add(parsed.universe);
    }
  });

  socket.bind(port, bindHost, () => {
    const addr = socket.address();
    logger?.log?.(
      `[ARTNET] Listening passively on UDP port ${addr.port} for live DMX feedback.`,
    );
  });

  function buildPayload(universeKeys) {
    const now = Date.now();
    const out = {};
    for (const u of universeKeys) {
      const data = universes.get(u);
      if (data) {
        out[String(u)] = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("base64");
      }
    }
    return JSON.stringify({
      active: lastPacketMs > 0 && now - lastPacketMs < ACTIVE_TIMEOUT_MS,
      lastPacketMs,
      universes: out,
    });
  }

  const flushTimer = setInterval(() => {
    if (clients.size === 0) {
      dirtyUniverses.clear();
      return;
    }
    const broadcast = (payload) => {
      for (const res of clients) {
        if (
          res.writableEnded ||
          res.destroyed ||
          res.writableLength > 256 * 1024
        ) {
          clients.delete(res);
          try {
            res.destroy();
          } catch {
            // ignore
          }
          continue;
        }
        try {
          res.write(payload);
        } catch {
          clients.delete(res);
        }
      }
    };
    const now = Date.now();
    if (dirtyUniverses.size > 0) {
      const keys = Array.from(dirtyUniverses);
      dirtyUniverses.clear();
      broadcast(`data: ${buildPayload(keys)}\n\n`);
      lastHeartbeatMs = now;
    } else if (now - lastHeartbeatMs >= KEEPALIVE_MS) {
      const active = lastPacketMs > 0 && now - lastPacketMs < ACTIVE_TIMEOUT_MS;
      broadcast(`data: ${JSON.stringify({ active, lastPacketMs, universes: {} })}\n\n`);
      lastHeartbeatMs = now;
    }
  }, STREAM_INTERVAL_MS);
  flushTimer.unref?.();

  function handleDmxRequest(req, res, authCheck) {
    const urlPath = (req.url || "").split("?")[0];
    if (urlPath !== "/api/dmx/stream" && urlPath !== "/api/dmx/status") {
      return false;
    }

    if (typeof authCheck === "function") {
      const auth = authCheck(req);
      if (!auth.ok) {
        res.statusCode = auth.status;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(
          JSON.stringify({
            ok: false,
            authRequired: Boolean(auth.authRequired),
            errorMessage: auth.error,
          }),
        );
        return true;
      }
    }

    if (urlPath === "/api/dmx/status") {
      const now = Date.now();
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(
        JSON.stringify({
          ok: true,
          active: lastPacketMs > 0 && now - lastPacketMs < ACTIVE_TIMEOUT_MS,
          lastPacketMs,
          universeCount: universes.size,
          clientCount: clients.size,
          dmxPacketCount,
          pollPacketCount,
          port,
        }),
      );
      return true;
    }

    if (req.method !== "GET") {
      res.statusCode = 405;
      res.end("Method not allowed");
      return true;
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    clients.add(res);
    // Send current snapshot immediately on connect
    try {
      res.write(`data: ${buildPayload(Array.from(universes.keys()))}\n\n`);
    } catch {
      clients.delete(res);
    }

    const cleanup = () => {
      clients.delete(res);
    };
    req.on("close", cleanup);
    res.on("error", cleanup);
    return true;
  }

  return {
    socket,
    universes,
    handleDmxRequest,
    close() {
      clearInterval(flushTimer);
      for (const res of clients) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      clients.clear();
      return new Promise((resolve) => {
        try {
          socket.close(() => resolve());
        } catch {
          resolve();
        }
      });
    },
  };
}
