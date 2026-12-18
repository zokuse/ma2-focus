import { translateTelnetErrorToPlainLanguage } from "../src/lib/plain-error-messages.ts";
import { parseMa2ListLines } from "../src/lib/showfile-store.ts";
import {
  connectTelnet,
  disconnectTelnet,
  execTelnetCommand,
  getTelnetStatus,
} from "../src/lib/telnet-client.ts";

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error("Payload terlalu besar."));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Payload JSON tidak valid."));
      }
    });
    req.on("error", reject);
  });
}

export async function handleTelnetApi(req, res) {
  const urlPath = (req.url || "").split("?")[0];
  if (urlPath !== "/api/telnet") {
    return false;
  }

  if (req.method === "GET") {
    sendJson(res, 200, getTelnetStatus());
    return true;
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        errorMessage: err instanceof Error ? err.message : "Payload tidak valid.",
      });
      return true;
    }

    if (body.action === "connect") {
      const status = await connectTelnet({
        host: body.host ?? "127.0.0.1",
        port: Number(body.port ?? 30000),
        username: body.username ?? "administrator",
        password: body.password ?? "",
      });
      sendJson(res, 200, {
        ok: status.state === "connected",
        ...status,
        plainError: status.lastError
          ? translateTelnetErrorToPlainLanguage(status.lastError)
          : undefined,
      });
      return true;
    }

    if (body.action === "disconnect") {
      const status = disconnectTelnet();
      sendJson(res, 200, { ok: true, ...status });
      return true;
    }

    if (body.action === "exec") {
      const result = await execTelnetCommand(body.command ?? "");
      sendJson(res, 200, {
        ...result,
        plainError: result.errorMessage
          ? translateTelnetErrorToPlainLanguage(result.errorMessage)
          : undefined,
      });
      return true;
    }

    if (body.action === "sync") {
      const status = getTelnetStatus();
      if (status.state !== "connected") {
        sendJson(res, 200, {
          ok: false,
          errorMessage:
            "Hubungkan mode Telnet Real (MA2) terlebih dahulu sebelum sync nama dari showfile.",
        });
        return true;
      }

      const [fixRes, grpRes, preRes, layRes] = [
        await execTelnetCommand("List Fixture 1 Thru 300", 2500),
        await execTelnetCommand("List Group 1 Thru 200", 2500),
        await execTelnetCommand("List Preset 2.1 Thru 2.120", 2500),
        await execTelnetCommand("List Layout 1 Thru 20", 2000),
      ];

      sendJson(res, 200, {
        ok: true,
        fixtures: parseMa2ListLines("fixture", fixRes.rawOutput ?? fixRes.replyLine),
        groups: parseMa2ListLines("group", grpRes.rawOutput ?? grpRes.replyLine),
        presets: parseMa2ListLines("preset", preRes.rawOutput ?? preRes.replyLine),
        layouts: parseMa2ListLines("layout", layRes.rawOutput ?? layRes.replyLine),
      });
      return true;
    }

    sendJson(res, 400, {
      ok: false,
      errorMessage: "Action Telnet tidak dikenali.",
    });
    return true;
  }

  sendJson(res, 405, { ok: false, errorMessage: "Method not allowed." });
  return true;
}
