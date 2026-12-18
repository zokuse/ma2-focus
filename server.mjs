/* global process, console */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleTelnetApi } from "./server/telnet-api.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, "dist");
const port = Number(process.env.PORT || 3000);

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

const server = http.createServer(async (req, res) => {
  try {
    if (await handleTelnetApi(req, res)) {
      return;
    }

    const reqPath = (req.url || "/").split("?")[0];
    const safeRel = path
      .normalize(reqPath === "/" ? "/index.html" : reqPath)
      .replace(/^(\.\.[/\\])+/, "");
    let filePath = path.join(distDir, safeRel);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, "index.html");
    }

    if (!fs.existsSync(filePath)) {
      res.statusCode = 404;
      res.end("dist/index.html belum dibuat. Jalankan npm run build terlebih dahulu.");
      return;
    }

    const ext = path.extname(filePath);
    res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.statusCode = 500;
    res.end(err instanceof Error ? err.message : "Internal server error");
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Virtual Console grandMA2 berjalan di http://localhost:${port}`);
});
