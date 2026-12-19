/* global process, setTimeout */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { translateTelnetErrorToPlainLanguage } from "../src/lib/plain-error-messages.ts";
import {
  parseMa2ListLines,
  parseMa2XmlExport,
} from "../src/lib/showfile-store.ts";
import {
  connectTelnet,
  disconnectTelnet,
  execTelnetCommand,
  getTelnetStatus,
} from "../src/lib/telnet-client.ts";
import { parseListVarPages } from "../src/lib/telnet-protocol.ts";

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

function findMA2Dir() {
  const programData = process.env.ProgramData || "C:\\ProgramData";
  const ma2Root = path.join(programData, "MA Lighting Technologies", "grandma");
  try {
    if (fs.existsSync(ma2Root)) {
      const dirs = fs
        .readdirSync(ma2Root, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith("gma2_V_"))
        .map((d) => d.name)
        .sort();
      if (dirs.length > 0) {
        return path.join(ma2Root, dirs[dirs.length - 1]);
      }
    }
  } catch {
    // ignore filesystem read errors
  }
  return path.join(ma2Root, "gma2_V_3.9.60");
}

async function waitForAndConsumeXml(filePath, timeoutMs = 2500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(filePath)) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const xml = fs.readFileSync(filePath, "utf8");
        fs.unlinkSync(filePath);
        return xml;
      } catch {
        return null;
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

function getLocalIpv4Options() {
  const nets = os.networkInterfaces();
  const ips = ["127.0.0.1", "2.0.0.1"];
  for (const list of Object.values(nets)) {
    for (const iface of list ?? []) {
      if (iface.family === "IPv4" && !iface.internal && !ips.includes(iface.address)) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

export async function handleTelnetApi(req, res) {
  const urlPath = (req.url || "").split("?")[0];
  if (urlPath !== "/api/telnet") {
    return false;
  }

  if (req.method === "GET") {
    sendJson(res, 200, {
      ...getTelnetStatus(),
      localIps: getLocalIpv4Options(),
    });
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

      const ma2Dir = findMA2Dir();
      const layoutDir = path.join(ma2Dir, "importexport");
      const patchDir = path.join(ma2Dir, "fixture_layers");

      let patchXml = null;
      let presetsXml = null;
      let groupsXml = null;
      let usedXmlExport = false;

      // Always inspect existing layouts first so Layout 2..N are discovered & named accurately
      const layRes = await execTelnetCommand("List Layout 1 Thru 32", 2500);
      const listedLayouts = parseMa2ListLines(
        "layout",
        layRes.rawOutput ?? layRes.replyLine,
      );
      const targetLayouts =
        listedLayouts.length > 0
          ? listedLayouts.slice(0, 8)
          : [{ id: 1, name: "Layout 1" }];

      const exportedLayouts = [];

      // 1. Export Patch XML + ALL Layout XMLs + Preset/Group XML when running on local onPC / ProgramData
      if (fs.existsSync(ma2Dir)) {
        await execTelnetCommand("CD Root", 1500);
        await execTelnetCommand("CD EditSetup", 1500);
        const layerCd = await execTelnetCommand("CD Layers", 1500);
        if (layerCd.ok && !layerCd.errorMessage) {
          const expPatch = await execTelnetCommand(
            'Export 1 Thru 256 "vma2_temp_patch" /noconfirm',
            12000,
          );
          await execTelnetCommand("CD Root", 1500);
          if (expPatch.ok) {
            patchXml = await waitForAndConsumeXml(
              path.join(patchDir, "vma2_temp_patch.xml"),
              4000,
            );
            if (patchXml) usedXmlExport = true;
          }
        } else {
          await execTelnetCommand("CD Root", 1500);
        }

        const parsedPatch = patchXml ? parseMa2XmlExport(patchXml) : null;

        for (const lay of targetLayouts) {
          const fileBase = `vma2_temp_layout_${lay.id}`;
          const expLayoutRes = await execTelnetCommand(
            `Export Layout ${lay.id} "${fileBase}" /noconfirm`,
            6000,
          );
          if (!expLayoutRes.ok) continue;
          const layoutXml = await waitForAndConsumeXml(
            path.join(layoutDir, `${fileBase}.xml`),
            3000,
          );
          if (!layoutXml) continue;
          usedXmlExport = true;

          const parsedLayout = parseMa2XmlExport(layoutXml);
          let layFixtures = parsedLayout.fixtures ?? [];
          if (
            layFixtures.length > 0 &&
            parsedPatch &&
            parsedPatch.patchNames.size > 0
          ) {
            layFixtures = layFixtures.map((f) => {
              const meta = parsedPatch.patchNames.get(f.id);
              return meta
                ? {
                    ...f,
                    kind: meta.kind ?? f.kind,
                    name: meta.name,
                    layer: meta.layer,
                    fixtureType: meta.fixtureType,
                  }
                : f;
            });
          }

          const xmlName = parsedLayout.layoutName?.trim();
          const listName = lay.name?.trim();
          const resolvedName =
            xmlName && xmlName !== String(lay.id)
              ? xmlName
              : listName && listName !== String(lay.id)
                ? listName
                : xmlName || listName || `Layout ${lay.id}`;

          exportedLayouts.push({
            id: lay.id,
            name: resolvedName,
            aspectRatio: parsedLayout.aspectRatio,
            fixtures: layFixtures,
          });
        }

        // Fallback if Layout XML had 0 subfixtures anywhere, generate grid from Patch XML
        if (
          exportedLayouts.every((l) => l.fixtures.length === 0) &&
          parsedPatch &&
          parsedPatch.fixtures.length > 0
        ) {
          if (exportedLayouts.length > 0) {
            exportedLayouts[0] = {
              ...exportedLayouts[0],
              fixtures: parsedPatch.fixtures,
            };
          } else {
            exportedLayouts.push({
              id: 1,
              name: "Patch Rig",
              fixtures: parsedPatch.fixtures,
            });
          }
        }

        const expPre = await execTelnetCommand(
          'Export Preset 2.1 Thru 2.120 "vma2_temp_presets" /noconfirm',
          4000,
        );
        if (expPre.ok) {
          presetsXml = await waitForAndConsumeXml(
            path.join(layoutDir, "vma2_temp_presets.xml"),
            2000,
          );
        }

        const expGrp = await execTelnetCommand(
          'Export Group 1 Thru 200 "vma2_temp_groups" /noconfirm',
          4000,
        );
        if (expGrp.ok) {
          groupsXml = await waitForAndConsumeXml(
            path.join(layoutDir, "vma2_temp_groups.xml"),
            2000,
          );
        }
      }

      const parsedPresetsXml = presetsXml ? parseMa2XmlExport(presetsXml) : null;
      const parsedGroupsXml = groupsXml ? parseMa2XmlExport(groupsXml) : null;

      const primaryLayout =
        exportedLayouts.find((l) => l.fixtures.length > 0) ?? exportedLayouts[0];
      const fixtures = primaryLayout?.fixtures ?? [];

      // 2. Fallback to Telnet `List` over LAN when local XML export isn't accessible
      let textFixtures = [];
      let groups = parsedGroupsXml?.groups ?? [];
      let presets = parsedPresetsXml?.presets ?? [];
      const layouts =
        exportedLayouts.length > 0 ? exportedLayouts : listedLayouts;

      if (fixtures.length === 0) {
        const fixRes = await execTelnetCommand("List Fixture 1 Thru 300", 2500);
        textFixtures = parseMa2ListLines(
          "fixture",
          fixRes.rawOutput ?? fixRes.replyLine,
        );
      }
      if (groups.length === 0) {
        const grpRes = await execTelnetCommand("List Group 1 Thru 200", 2500);
        groups = parseMa2ListLines("group", grpRes.rawOutput ?? grpRes.replyLine);
      }
      if (presets.length === 0) {
        const preRes = await execTelnetCommand(
          "List Preset 2.1 Thru 2.120",
          2500,
        );
        presets = parseMa2ListLines(
          "preset",
          preRes.rawOutput ?? preRes.replyLine,
        );
      }

      const varRes = await execTelnetCommand("ListVar", 2000);
      const activePages = parseListVarPages(
        varRes.rawOutput ?? varRes.replyLine,
      );

      sendJson(res, 200, {
        ok: true,
        syncMode: usedXmlExport ? "xml-export" : "telnet-list",
        fixtures,
        textFixtures,
        groups,
        presets,
        layouts,
        activePages,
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
