/* global process, console, setTimeout, __dirname */
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  handleTelnetApi,
  isAuthorizedRequest,
  startTelnetAutoConnect,
} from "./server/telnet-api.mjs";
import {
  DISCOVERY_PORT,
  getLanIpv4Addresses,
  startLanDiscovery,
} from "./server/lan-discovery.mjs";
import { ARTNET_PORT, startArtNetListener } from "./server/artnet-listener.mjs";

function resolveDistDir() {
  if (process.env.VMA2_DIST_DIR) {
    return path.resolve(process.env.VMA2_DIST_DIR);
  }
  if (typeof __dirname === "string" && __dirname) {
    return path.resolve(__dirname, "dist");
  }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "dist");
}

function getLanUrls(listenPort) {
  return getLanIpv4Addresses().map((ip) => `http://${ip}:${listenPort}`);
}

const distDir = resolveDistDir();
if (!process.env.VMA2_BUILD_ID) {
  try {
    const htmlPath = path.join(distDir, "index.html");
    if (fs.existsSync(htmlPath)) {
      process.env.VMA2_BUILD_ID = crypto
        .createHash("sha256")
        .update(fs.readFileSync(htmlPath))
        .digest("hex")
        .slice(0, 12);
    }
  } catch {
    // ignore if dist/index.html unavailable
  }
}
const rawPort = Number(process.env.PORT || 3000);
const port =
  Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535
    ? rawPort
    : 3000;
const host = process.env.HOST || "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  );
}

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);
  try {
    if (await handleTelnetApi(req, res)) {
      return;
    }
    if (artnetHandle && artnetHandle.handleDmxRequest(req, res, isAuthorizedRequest)) {
      return;
    }

    const rawPath = (req.url || "/").split("?")[0];
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      res.statusCode = 400;
      res.end("Bad request");
      return;
    }

    const relPath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^[/\\]+/, "");
    const resolved = path.resolve(distDir, relPath);
    const insideDist =
      resolved === distDir || resolved.startsWith(distDir + path.sep);

    if (!insideDist) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }

    let filePath = resolved;
    const requestedExt = path.extname(decodedPath);
    const existsAsFile = fs.existsSync(filePath) && !fs.statSync(filePath).isDirectory();

    if (!existsAsFile) {
      // Return real 404 for missing static assets instead of masking with index.html
      if (requestedExt && requestedExt !== ".html") {
        res.statusCode = 404;
        res.end("Not found");
        return;
      }
      filePath = path.join(distDir, "index.html");
    }

    if (!fs.existsSync(filePath)) {
      res.statusCode = 404;
      res.end("dist/index.html has not been built yet. Run npm run build first.");
      return;
    }

    const ext = path.extname(filePath);
    res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
    if (filePath.includes(`${path.sep}assets${path.sep}`)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else if (ext === ".html") {
      res.setHeader("Cache-Control", "no-cache");
    }

    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end("Internal server error");
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end(err instanceof Error ? err.message : "Internal server error");
    }
  }
});

let discoveryHandle = null;
let artnetHandle = null;
let autoConnectHandle = null;

server.listen(port, host, () => {
  console.log(`MA2 Focus Server listening on http://${host}:${port}`);

  if (process.env.VMA2_AUTO_CONNECT === "1") {
    autoConnectHandle = startTelnetAutoConnect();
  }

  const rawArtNetPort = process.env.VMA2_ARTNET_PORT;
  const artNetPort =
    rawArtNetPort === undefined || rawArtNetPort === ""
      ? ARTNET_PORT
      : Number(rawArtNetPort);
  if (Number.isInteger(artNetPort) && artNetPort > 0 && artNetPort <= 65535) {
    artnetHandle = startArtNetListener({
      port: artNetPort,
      bindHost: "0.0.0.0",
    });
  }

  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    const lanUrls = host === "0.0.0.0" ? getLanUrls(port) : [`http://${host}:${port}`];
    if (lanUrls.length > 0) {
      console.log(`Network access: ${lanUrls.join(" | ")}`);
    }
    if (!process.env.VMA2_API_TOKEN) {
      console.log(
        "[INFO] Network mode open without VMA2_API_TOKEN (safe on a private studio/FOH network).",
      );
    }
    const rawDiscoveryPort = process.env.VMA2_DISCOVERY_PORT;
    const discoveryPort =
      rawDiscoveryPort === undefined || rawDiscoveryPort === ""
        ? DISCOVERY_PORT
        : Number(rawDiscoveryPort);
    if (Number.isInteger(discoveryPort) && discoveryPort > 0 && discoveryPort <= 65535) {
      discoveryHandle = startLanDiscovery({
        httpPort: port,
        discoveryPort,
        appVersion: process.env.VMA2_APP_VERSION || "1.3.1",
        authRequired: Boolean((process.env.VMA2_API_TOKEN || "").trim()),
      });
    }
  }
});

const shutdown = (reason) => {
  console.log(`[SERVER] Stopping server (${reason})...`);
  if (autoConnectHandle) {
    autoConnectHandle.stop();
    autoConnectHandle = null;
  }
  if (discoveryHandle) {
    discoveryHandle.close().catch(() => {});
    discoveryHandle = null;
  }
  if (artnetHandle) {
    artnetHandle.close().catch(() => {});
    artnetHandle = null;
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
// When launched from the desktop tray wrapper, closing stdin signals graceful exit
if (process.env.VMA2_WATCH_STDIN === "1") {
  process.stdin.resume();
  process.stdin.on("end", () => shutdown("parent closed"));
}
