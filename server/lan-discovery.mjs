/* global console, Buffer */
import dgram from "node:dgram";
import os from "node:os";

export const DISCOVERY_PORT = 30001;
export const DISCOVERY_PROBE = "VMA2_DISCOVER_V1";
export const DISCOVERY_SERVICE_ID = "virtual-grandma2";
export const DISCOVERY_PROTOCOL_VERSION = 1;

export function getLanIpv4Addresses() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const iface of list ?? []) {
      if (iface.family === "IPv4" && !iface.internal && !ips.includes(iface.address)) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

export function buildDiscoveryResponse({
  httpPort,
  hostname = os.hostname(),
  appVersion = "1.3.0",
  authRequired = false,
  addresses = getLanIpv4Addresses(),
}) {
  return {
    service: DISCOVERY_SERVICE_ID,
    version: DISCOVERY_PROTOCOL_VERSION,
    appVersion,
    name: hostname,
    httpPort,
    authRequired: Boolean(authRequired),
    urls: addresses.map((ip) => `http://${ip}:${httpPort}`),
  };
}

/**
 * Starts a lightweight UDP responder so the Android companion app can
 * auto-discover this server on the local Wi-Fi / LAN without extra deps.
 * Never throws on port conflict; logs a warning and returns null instead.
 */
export function startLanDiscovery({
  httpPort,
  discoveryPort = DISCOVERY_PORT,
  bindHost = "0.0.0.0",
  appVersion = "1.3.0",
  authRequired = false,
  logger = console,
} = {}) {
  const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });

  socket.on("error", (err) => {
    logger?.warn?.(
      `[DISCOVERY] UDP port ${discoveryPort} unavailable (${err.message}); auto-discovery disabled.`,
    );
    try {
      socket.close();
    } catch {
      // ignore close errors
    }
  });

  socket.on("message", (msg, rinfo) => {
    if (!msg || msg.length > 64) return;
    if (msg.toString("utf8").trim() !== DISCOVERY_PROBE) return;

    const payload = buildDiscoveryResponse({
      httpPort,
      appVersion,
      authRequired,
    });
    const buffer = Buffer.from(JSON.stringify(payload), "utf8");
    socket.send(buffer, 0, buffer.length, rinfo.port, rinfo.address, (err) => {
      if (err) {
        logger?.warn?.(`[DISCOVERY] Failed to reply to probe from ${rinfo.address}: ${err.message}`);
      }
    });
  });

  socket.bind(discoveryPort, bindHost, () => {
    try {
      socket.setBroadcast(true);
    } catch {
      // ignore if unsupported by environment
    }
    const addr = socket.address();
    logger?.log?.(
      `[DISCOVERY] Network auto-discovery active on UDP port ${addr.port}.`,
    );
  });

  return {
    socket,
    close() {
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
