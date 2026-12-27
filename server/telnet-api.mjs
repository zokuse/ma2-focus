/* global process, setTimeout, clearTimeout, setInterval, clearInterval, URL, Buffer, console */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { translateTelnetErrorToPlainLanguage } from "../src/lib/plain-error-messages.ts";
import {
  parseMa2AttributeEncoderResolution,
  parseMa2AttributeEncoderResolutions,
  parseMa2AttributePresetType,
  parseMa2ChannelFunctionRange,
  parseMa2ChannelFunctionsList,
  parseMa2ChannelSetsList,
  parseMa2ChannelTypesList,
  parseMa2FixtureTypesXml,
  parseMa2ListLines,
  parseMa2SubFixtureListProps,
  parseMa2XmlExport,
} from "../src/lib/showfile-store.ts";
import {
  connectTelnet,
  disconnectTelnet,
  execTelnetCommand,
  getTelnetStatus,
  runTelnetTransaction,
  validateTelnetHost,
  validateTelnetPort,
} from "../src/lib/telnet-client.ts";
import { parseListVarPages } from "../src/lib/telnet-protocol.ts";

const MAX_JSON_BODY_BYTES = 64 * 1024;
const API_TOKEN = (process.env.VMA2_API_TOKEN || "").trim();
let inFlightSyncPromise = null;
let cachedShowfile = null;
let cachedShowfileAt = 0;
let cachedShowfileVersion = 0;
let cachedPatchMeta = null; // { showfileName, ftByNo: Map<number, { ftKey, channels }>, subPropsBySig: Map<string, props> }
let manuallyDisconnected = false;

/**
 * Automatically connects to a local grandMA2 Telnet session on server startup
 * and retries quietly until grandMA2 is reachable (unless user explicitly disconnects).
 * Triggers showfile auto-sync immediately on successful connection.
 */
export function startTelnetAutoConnect({
  host = process.env.VMA2_MA2_HOST || "127.0.0.1",
  port = Number(process.env.VMA2_MA2_PORT || 30000),
  username = process.env.VMA2_MA2_USER || "administrator",
  password = process.env.VMA2_MA2_PASS || "admin",
  intervalMs = 6000,
} = {}) {
  const safeHost = validateTelnetHost(String(host).trim());
  const safePort = validateTelnetPort(port);
  if (!safeHost || safePort === null) {
    console.log("[TELNET] Auto-connect disabled: invalid VMA2_MA2_HOST/PORT.");
    return { stop() {} };
  }

  let stopped = false;
  let attempting = false;
  let checkingShowfile = false;
  let lastShowCheckMs = 0;
  let lastFailMsg = "";

  const tryConnect = async () => {
    if (stopped || attempting || manuallyDisconnected) return;
    const current = getTelnetStatus();
    if (current.state === "connected") {
      // Lightweight periodic check (every 25s) for active showfile change in grandMA2
      if (
        !checkingShowfile &&
        !inFlightSyncPromise &&
        cachedShowfile?.showfileName &&
        Date.now() - lastShowCheckMs >= 25_000
      ) {
        lastShowCheckMs = Date.now();
        checkingShowfile = true;
        try {
          const lv = await execTelnetCommand("ListVar", { timeoutMs: 2000 });
          if (lv.ok && lv.rawOutput) {
            const m = lv.rawOutput.match(/\$SHOWFILE\s*=\s*"?([^"\r\n]+?)"?\s*$/im);
            const liveShow = m ? m[1].trim() : "";
            if (liveShow && liveShow !== cachedShowfile.showfileName) {
              console.log(
                `[SYNC] Showfile changed (${cachedShowfile.showfileName} -> ${liveShow}), auto-resyncing...`,
              );
              void runShowfileSync().catch(() => {});
            }
          }
        } catch {
          // ignore transient check failure
        } finally {
          checkingShowfile = false;
        }
      }
      return;
    }

    attempting = true;
    try {
      const status = await connectTelnet({
        host: safeHost,
        port: safePort,
        username,
        password,
      });
      if (stopped) return;
      if (status.state === "connected") {
        lastFailMsg = "";
        cachedShowfile = null;
        cachedShowfileAt = 0;
        cachedPatchMeta = null;
        console.log(
          `[TELNET] Auto-connected to ${safeHost}:${safePort} (${status.prompt}${status.ma2Version ? `, MA2 v${status.ma2Version}` : ""})`,
        );
        console.log("[SYNC] Auto-sync started on connect.");
        void runShowfileSync().catch(() => {
          // error already logged inside runShowfileSync
        });
      } else {
        const msg = status.lastError || status.state || "unreachable";
        if (msg !== lastFailMsg) {
          lastFailMsg = msg;
          console.log(`[TELNET] Waiting for grandMA2 on ${safeHost}:${safePort} (${msg})`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "unknown error";
      if (msg !== lastFailMsg) {
        lastFailMsg = msg;
        console.log(`[TELNET] Waiting for grandMA2 on ${safeHost}:${safePort} (${msg})`);
      }
    } finally {
      attempting = false;
    }
  };

  const initialTimer = setTimeout(() => {
    void tryConnect();
  }, 800);
  initialTimer.unref?.();

  const retryTimer = setInterval(() => {
    void tryConnect();
  }, intervalMs);
  retryTimer.unref?.();

  return {
    stop() {
      stopped = true;
      clearTimeout(initialTimer);
      clearInterval(retryTimer);
    },
  };
}

function cleanStaleTempXmlFiles(candidateDirs, maxAgeMs = 2 * 60 * 1000) {
  const now = Date.now();
  for (const dir of candidateDirs) {
    for (const sub of ["importexport", "fixture_layers", "library"]) {
      const targetDir = path.join(dir, sub);
      try {
        if (!fs.existsSync(targetDir)) continue;
        for (const entry of fs.readdirSync(targetDir)) {
          if (!entry.startsWith("vma2_tmp_") || !entry.endsWith(".xml")) continue;
          const full = path.join(targetDir, entry);
          const stat = fs.statSync(full);
          if (now - stat.mtimeMs > maxAgeMs) {
            fs.unlinkSync(full);
          }
        }
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function getHostnameFromHeader(value) {
  if (!value || typeof value !== "string") return null;
  try {
    return new URL(`http://${value}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function safeTokenEquals(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isAuthorizedRequest(req) {
  // Block cross-site browser requests (CSRF / malicious webpage posting to localhost)
  const fetchSite = req.headers["sec-fetch-site"];
  if (fetchSite === "cross-site") {
    return { ok: false, status: 403, error: "Permintaan cross-site ditolak." };
  }

  const origin = req.headers["origin"];
  const hostHeader = req.headers["host"];
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase();
      const reqHost = getHostnameFromHeader(hostHeader);
      if (!reqHost || originHost !== reqHost) {
        return {
          ok: false,
          status: 403,
          error: "Origin tidak cocok dengan host server.",
        };
      }
    } catch {
      return { ok: false, status: 403, error: "Header Origin tidak valid." };
    }
  }

  if (API_TOKEN) {
    const authHeader = req.headers["authorization"] || "";
    const bearer = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const headerToken = req.headers["x-api-token"];
    const provided = bearer || (typeof headerToken === "string" ? headerToken.trim() : "");
    if (!safeTokenEquals(provided, API_TOKEN)) {
      return {
        ok: false,
        status: 401,
        authRequired: true,
        error: "Token API diperlukan atau tidak valid.",
      };
    }
  }

  return { ok: true };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on("data", (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        const err = new Error("Payload terlalu besar.");
        err.code = "PAYLOAD_TOO_LARGE";
        fail(err);
        req.resume(); // discard remaining bytes without buffering in RAM
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Payload JSON tidak valid."));
      }
    });

    req.on("error", (err) => fail(err));
  });
}

function getCandidateMA2Dirs(preferredVersion = null) {
  const programData = process.env.ProgramData || "C:\\ProgramData";
  const ma2Root = path.join(programData, "MA Lighting Technologies", "grandma");
  const candidates = [];
  try {
    if (fs.existsSync(ma2Root)) {
      const dirs = fs
        .readdirSync(ma2Root, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith("gma2_V_"))
        .map((d) => d.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

      const preferredFolder = preferredVersion ? `gma2_V_${preferredVersion}` : null;
      if (preferredFolder && dirs.includes(preferredFolder)) {
        candidates.push(path.join(ma2Root, preferredFolder));
      }
      for (const name of dirs) {
        const full = path.join(ma2Root, name);
        if (!candidates.includes(full)) {
          candidates.push(full);
        }
      }
    }
  } catch {
    // ignore filesystem read errors
  }
  return candidates;
}

function removeFilesQuietly(filePaths) {
  for (const filePath of filePaths) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

async function waitForAndConsumeXml(filePaths, timeoutMs = 2500) {
  const paths = Array.isArray(filePaths) ? filePaths : [filePaths];
  const start = Date.now();
  const lastSizes = new Map();
  const stableTicks = new Map();

  while (Date.now() - start < timeoutMs) {
    for (const filePath of paths) {
      try {
        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          const prevSize = lastSizes.get(filePath) ?? -1;
          if (stat.size > 0 && stat.size === prevSize) {
            const ticks = (stableTicks.get(filePath) ?? 0) + 1;
            stableTicks.set(filePath, ticks);
            const xml = fs.readFileSync(filePath, "utf8");
            if (xml.includes("</MA>") || ticks >= 2) {
              removeFilesQuietly(paths);
              return xml;
            }
          } else {
            lastSizes.set(filePath, stat.size);
            stableTicks.set(filePath, 0);
          }
        }
      } catch {
        // file may still be mid-write on Windows; keep polling
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  removeFilesQuietly(paths);
  return null;
}

function isNonFatalPatchExportError(execRes) {
  const msg = `${execRes?.errorMessage ?? ""} ${execRes?.replyLine ?? ""}`.toLowerCase();
  return (
    msg.includes("no cue source given") ||
    msg.includes("error #28")
  );
}

function getLocalIpv4Options() {
  const nets = os.networkInterfaces();
  const ips = ["127.0.0.1", "2.0.0.1"];
  for (const list of Object.values(nets)) {
    for (const iface of list ?? []) {
      if (
        iface.family === "IPv4" &&
        !iface.internal &&
        !ips.includes(iface.address)
      ) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

function isLocalMa2Host(host) {
  const normalized = (host || "").trim().toLowerCase();
  if (
    normalized === "127.0.0.1" ||
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "2.0.0.1"
  ) {
    return true;
  }
  return getLocalIpv4Options().includes(normalized);
}

export async function runShowfileSync() {
  const status = getTelnetStatus();
  if (status.state !== "connected") {
    return {
      ok: false,
      errorMessage:
        "Hubungkan mode Telnet Real (MA2) terlebih dahulu sebelum sync nama dari showfile.",
    };
  }

  // Deduplicate concurrent sync requests so double-taps or multiple clients don't pile up exports on MA2
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  const candidateDirs = getCandidateMA2Dirs(status.ma2Version);
  const useLocalXml = isLocalMa2Host(status.host) && candidateDirs.length > 0;
  const syncId = crypto.randomBytes(4).toString("hex");

  if (useLocalXml) {
    cleanStaleTempXmlFiles(candidateDirs);
  }

  inFlightSyncPromise = runTelnetTransaction(async (execTx) => {
    const ensureAlive = (txRes) => {
      if (txRes && txRes.status === "BLOCKED") {
        throw new Error("DISCONNECTED_MID_SYNC");
      }
      return txRes;
    };

    try {
      let showfileName = null;
      let patchXml = null;
      let fixtureTypesXml = null;
      let presetsXml = null;
      let groupsXml = null;
      const extraPresetXmlByTab = {};
      const exportedLayouts = [];
      const subFixturePropsMap = new Map();
      const telnetFixtureTypeMap = new Map();
      let listedLayouts = [];
      let layoutsOk = false;
      let groupsOk = false;
      let presetsOk = false;
      const encoderResolutions = {};

      // Query Layout 1 only (single-layout sync keeps responses fast on grandMA2).
      const layListRes = ensureAlive(await execTx("List Layout 1", 2500));
      if (layListRes.ok) {
        layoutsOk = true;
        listedLayouts = parseMa2ListLines(
          "layout",
          layListRes.rawOutput ?? layListRes.replyLine,
        );
      }

      // 1. Export XML only when connected to a local grandMA2 onPC instance
      if (useLocalXml) {
        const layoutFilesFor = (name) =>
          candidateDirs.map((d) => path.join(d, "importexport", `${name}.xml`));
        const patchFilesFor = (name) =>
          candidateDirs.map((d) => path.join(d, "fixture_layers", `${name}.xml`));

        const patchName = `vma2_tmp_pat_${syncId}`;
        const patchFiles = patchFilesFor(patchName);
        removeFilesQuietly(patchFiles);

        let attemptedEditSetup = false;
        try {
          ensureAlive(await execTx("CD Root", { timeoutMs: 1500, allowSetupPrompt: true }));
          attemptedEditSetup = true;
          const editRes = ensureAlive(
            await execTx("CD EditSetup", { timeoutMs: 3000, allowSetupPrompt: true }),
          );
          if (editRes.ok) {
            const layerCd = ensureAlive(
              await execTx("CD Layers", { timeoutMs: 3000, allowSetupPrompt: true }),
            );
            if (layerCd.ok && !layerCd.errorMessage) {
              const expPatch = ensureAlive(
                await execTx(`Export 1 Thru 256 "${patchName}" /noconfirm`, {
                  timeoutMs: 15000,
                  allowSetupPrompt: true,
                }),
              );
              if (expPatch.ok || isNonFatalPatchExportError(expPatch)) {
                patchXml = await waitForAndConsumeXml(patchFiles, 12000);
              }
            }
            // Best-effort FixtureTypes export so Art-Net DMX feedback maps Dim/Pan/Tilt/RGB offsets.
            const ftName = `vma2_tmp_ft_${syncId}`;
            const ftFiles = candidateDirs.flatMap((d) => [
              path.join(d, "library", `${ftName}.xml`),
              path.join(d, "fixtures", `${ftName}.xml`),
            ]);
            removeFilesQuietly(ftFiles);
            await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
            const ftCd = await execTx("CD FixtureTypes", {
              timeoutMs: 3000,
              allowSetupPrompt: true,
            });
            if (ftCd.ok && !ftCd.errorMessage) {
              const expFt = await execTx(
                `Export 1 Thru 128 "${ftName}" /noconfirm`,
                { timeoutMs: 8000, allowSetupPrompt: true },
              );
              if (expFt.ok) {
                fixtureTypesXml = await waitForAndConsumeXml(
                  [...ftFiles, ...layoutFilesFor(ftName)],
                  4000,
                );
              }
            }

            // Read per-fixture PanOffset / TiltOffset / DMX Invert / Swap for moving heads
            // directly from grandMA2 `EditSetup/Layers`, since Export XML omits those fields.
            if (patchXml) {
              const prePatch = parseMa2XmlExport(patchXml);
              const preFtMap = parseMa2FixtureTypesXml(
                `${patchXml}\n${fixtureTypesXml ?? ""}`,
              );
              const patchShowName = prePatch.showfileName || "";
              const reuseCache =
                Boolean(cachedPatchMeta) &&
                Boolean(patchShowName) &&
                cachedPatchMeta.showfileName === patchShowName;
              const nextPatchMeta = {
                showfileName: patchShowName,
                ftByNo: reuseCache ? new Map(cachedPatchMeta.ftByNo) : new Map(),
                subPropsBySig: reuseCache
                  ? new Map(cachedPatchMeta.subPropsBySig)
                  : new Map(),
              };
              let cachedFtHits = 0;
              let cachedOffsetHits = 0;
              const attrPresetCache = new Map();
              const attrResCache = new Map();
              const isContinuousAttr = (a) =>
                a === "PAN" ||
                a === "TILT" ||
                a === "DIM" ||
                a === "FOCUS" ||
                a === "ZOOM" ||
                a.startsWith("COLORRGB") ||
                a.startsWith("COLORCMY");

              // Fallback for encrypted manufacturer-library (.xmlp) FixtureTypes that grandMA2
              // writes inside `<Encrypted_ elementName="FixtureType">` during XML export.
              // Read their channel map directly via `List` inside `EditSetup/FixtureTypes`.
              if (ftCd.ok && !ftCd.errorMessage) {
                const missingFtByNo = new Map();
                for (const meta of prePatch.patchNames.values()) {
                  if (!meta.fixtureTypeNo || missingFtByNo.has(meta.fixtureTypeNo)) continue;
                  if (missingFtByNo.size >= 24) break;
                  const ftKey = meta.fixtureType
                    ? meta.fixtureType.replace(/^\d+\s+/, "").trim().toLowerCase()
                    : "";
                  let found =
                    preFtMap.get(`#${meta.fixtureTypeNo}`) ??
                    (ftKey ? preFtMap.get(ftKey) : undefined);
                  if (!found && ftKey) {
                    for (const [k, v] of preFtMap.entries()) {
                      if (!k.startsWith("#") && ftKey.startsWith(k)) {
                        found = v;
                        break;
                      }
                    }
                  }
                  if (!found && reuseCache) {
                    const cachedFt = nextPatchMeta.ftByNo.get(meta.fixtureTypeNo);
                    if (cachedFt && cachedFt.ftKey === ftKey) {
                      telnetFixtureTypeMap.set(`#${meta.fixtureTypeNo}`, cachedFt.channels);
                      preFtMap.set(`#${meta.fixtureTypeNo}`, cachedFt.channels);
                      if (ftKey) {
                        telnetFixtureTypeMap.set(ftKey, cachedFt.channels);
                        preFtMap.set(ftKey, cachedFt.channels);
                      }
                      cachedFtHits += 1;
                      continue;
                    }
                  }
                  if (!found) {
                    missingFtByNo.set(meta.fixtureTypeNo, ftKey);
                  }
                }

                for (const [ftNo, ftKey] of missingFtByNo.entries()) {
                  const enterFt = await execTx(`CD ${ftNo}`, {
                    timeoutMs: 2000,
                    allowSetupPrompt: true,
                  });
                  if (!enterFt.ok || enterFt.errorMessage) continue;
                  const enterMods = await execTx("CD Modules", {
                    timeoutMs: 2000,
                    allowSetupPrompt: true,
                  });
                  if (!enterMods.ok || enterMods.errorMessage) {
                    await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                    continue;
                  }
                  const enterMod1 = await execTx("CD 1", {
                    timeoutMs: 2000,
                    allowSetupPrompt: true,
                  });
                  if (!enterMod1.ok || enterMod1.errorMessage) {
                    await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                    await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                    continue;
                  }
                  const listModRes = await execTx("List", {
                    timeoutMs: 2500,
                    allowSetupPrompt: true,
                  });
                  const parsedMod =
                    listModRes.ok && listModRes.rawOutput
                      ? parseMa2ChannelTypesList(listModRes.rawOutput)
                      : null;
                  if (parsedMod) {
                    if (parsedMod.panChannelNo) {
                      const enterPan = await execTx(`CD ${parsedMod.panChannelNo}`, {
                        timeoutMs: 1500,
                        allowSetupPrompt: true,
                      });
                      if (enterPan.ok && !enterPan.errorMessage) {
                        const panList = await execTx("List", {
                          timeoutMs: 2000,
                          allowSetupPrompt: true,
                        });
                        const panRange =
                          panList.ok && panList.rawOutput
                            ? parseMa2ChannelFunctionRange(panList.rawOutput)
                            : null;
                        if (panRange) {
                          parsedMod.channels.panMinDeg = panRange.from;
                          parsedMod.channels.panMaxDeg = panRange.to;
                          const panAttr = parsedMod.channels.attributes?.find((a) => a.attr === "PAN");
                          if (panAttr) {
                            panAttr.from = panRange.from;
                            panAttr.to = panRange.to;
                          }
                        }
                        await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                      }
                    }
                    if (parsedMod.tiltChannelNo) {
                      const enterTilt = await execTx(`CD ${parsedMod.tiltChannelNo}`, {
                        timeoutMs: 1500,
                        allowSetupPrompt: true,
                      });
                      if (enterTilt.ok && !enterTilt.errorMessage) {
                        const tiltList = await execTx("List", {
                          timeoutMs: 2000,
                          allowSetupPrompt: true,
                        });
                        const tiltRange =
                          tiltList.ok && tiltList.rawOutput
                            ? parseMa2ChannelFunctionRange(tiltList.rawOutput)
                            : null;
                        if (tiltRange) {
                          parsedMod.channels.tiltMinDeg = tiltRange.from;
                          parsedMod.channels.tiltMaxDeg = tiltRange.to;
                          const tiltAttr = parsedMod.channels.attributes?.find((a) => a.attr === "TILT");
                          if (tiltAttr) {
                            tiltAttr.from = tiltRange.from;
                            tiltAttr.to = tiltRange.to;
                          }
                        }
                        await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                      }
                    }
                    if (parsedMod.channels.attributes?.length) {
                      const attrList = parsedMod.channels.attributes ?? [];
                      // 1. Read exact grandMA2 PresetType tab for each unique attribute (e.g. DIMMERCURVE -> DIMMER)
                      for (const attrDef of attrList) {
                        if (attrPresetCache.has(attrDef.attr)) {
                          const cachedPt = attrPresetCache.get(attrDef.attr);
                          if (cachedPt) attrDef.preset = cachedPt;
                          continue;
                        }
                        const ptRes = await execTx(`List Attribute "${attrDef.attr}"`, {
                          timeoutMs: 1500,
                          allowSetupPrompt: true,
                        });
                        const exactPt =
                          ptRes.ok && ptRes.rawOutput
                            ? parseMa2AttributePresetType(ptRes.rawOutput)
                            : null;
                        attrPresetCache.set(attrDef.attr, exactPt);
                        if (exactPt) attrDef.preset = exactPt;
                        const exactRes =
                          ptRes.ok && ptRes.rawOutput
                            ? parseMa2AttributeEncoderResolution(ptRes.rawOutput)
                            : null;
                        attrResCache.set(attrDef.attr.toUpperCase(), exactRes);
                        if (exactRes) {
                          encoderResolutions[attrDef.attr.toUpperCase()] = exactRes;
                        }
                      }

                      // 2. Read built-in ChannelSets (e.g. COLOR1: open, red, green...) for discrete attributes
                      for (const attrDef of attrList) {
                        if (isContinuousAttr(attrDef.attr)) continue;
                        const ctNo = parsedMod.channelNoByAttr?.[attrDef.attr];
                        if (!ctNo) continue;
                        const enterCt = await execTx(`CD ${ctNo}`, {
                          timeoutMs: 1500,
                          allowSetupPrompt: true,
                        });
                        if (!enterCt.ok || enterCt.errorMessage) continue;
                        const cfListRes = await execTx("List", {
                          timeoutMs: 1800,
                          allowSetupPrompt: true,
                        });
                        const cfs =
                          cfListRes.ok && cfListRes.rawOutput
                            ? parseMa2ChannelFunctionsList(cfListRes.rawOutput)
                            : [];
                        const collectedSets = [];
                        for (const cf of cfs.slice(0, 6)) {
                          if (collectedSets.length >= 64) break;
                          const enterCf = await execTx(`CD ${cf.no}`, {
                            timeoutMs: 1200,
                            allowSetupPrompt: true,
                          });
                          if (!enterCf.ok || enterCf.errorMessage) continue;
                          const csRes = await execTx("List", {
                            timeoutMs: 1800,
                            allowSetupPrompt: true,
                          });
                          if (csRes.ok && csRes.rawOutput) {
                            const sets = parseMa2ChannelSetsList(csRes.rawOutput);
                            for (const s of sets) {
                              if (collectedSets.length >= 64) break;
                              collectedSets.push(s);
                            }
                          }
                          await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                        }
                        if (collectedSets.length > 0) {
                          attrDef.sets = collectedSets;
                        }
                        await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                      }
                    }

                    telnetFixtureTypeMap.set(`#${ftNo}`, parsedMod.channels);
                    preFtMap.set(`#${ftNo}`, parsedMod.channels);
                    if (ftKey) {
                      telnetFixtureTypeMap.set(ftKey, parsedMod.channels);
                      preFtMap.set(ftKey, parsedMod.channels);
                    }
                    nextPatchMeta.ftByNo.set(ftNo, { ftKey, channels: parsedMod.channels });
                  }
                  await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                  await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                  await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                }
                if (missingFtByNo.size > 0) {
                  console.log(
                    `[SYNC] Library FixtureTypes loaded via Telnet List (${missingFtByNo.size} checked).`,
                  );
                }
              }

              const byLayer = new Map();
              let count = 0;
              for (const [key, meta] of prePatch.patchNames.entries()) {
                if (count >= 64) break;
                if (!meta.layerNo || !meta.fixtureNo) continue;
                const ftKey = meta.fixtureType
                  ? meta.fixtureType.replace(/^\d+\s+/, "").trim().toLowerCase()
                  : "";
                let ch =
                  (meta.fixtureTypeNo
                    ? preFtMap.get(`#${meta.fixtureTypeNo}`)
                    : undefined) ?? (ftKey ? preFtMap.get(ftKey) : undefined);
                if (!ch && ftKey) {
                  for (const [k, v] of preFtMap.entries()) {
                    if (!k.startsWith("#") && ftKey.startsWith(k)) {
                      ch = v;
                      break;
                    }
                  }
                }
                if (!ch || (!ch.pan && !ch.tilt)) continue;
                count += 1;
                const sig = `${key}@${meta.layerNo}:${meta.fixtureNo}:${meta.fixtureTypeNo ?? 0}:${meta.dmxUniverse ?? 0}:${meta.dmxAddress ?? 0}`;
                if (reuseCache && nextPatchMeta.subPropsBySig.has(sig)) {
                  const cachedProps = nextPatchMeta.subPropsBySig.get(sig);
                  if (cachedProps && Object.keys(cachedProps).length > 0) {
                    subFixturePropsMap.set(key, cachedProps);
                  }
                  cachedOffsetHits += 1;
                  continue;
                }
                const list = byLayer.get(meta.layerNo) ?? [];
                list.push({ key, fixtureNo: meta.fixtureNo, sig });
                byLayer.set(meta.layerNo, list);
              }

              if (byLayer.size > 0) {
                await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                const backToLayers = await execTx("CD Layers", {
                  timeoutMs: 2500,
                  allowSetupPrompt: true,
                });
                if (backToLayers.ok && !backToLayers.errorMessage) {
                  for (const [layerNo, items] of byLayer.entries()) {
                    const enterLayer = await execTx(`CD ${layerNo}`, {
                      timeoutMs: 2000,
                      allowSetupPrompt: true,
                    });
                    if (!enterLayer.ok || enterLayer.errorMessage) continue;
                    for (const item of items) {
                      const enterFix = await execTx(`CD ${item.fixtureNo}`, {
                        timeoutMs: 2000,
                        allowSetupPrompt: true,
                      });
                      if (!enterFix.ok || enterFix.errorMessage) continue;
                      const listRes = await execTx("List", {
                        timeoutMs: 2000,
                        allowSetupPrompt: true,
                      });
                      if (listRes.ok && listRes.rawOutput) {
                        const props = parseMa2SubFixtureListProps(listRes.rawOutput) ?? {};
                        nextPatchMeta.subPropsBySig.set(item.sig, props);
                        if (Object.keys(props).length > 0) {
                          subFixturePropsMap.set(item.key, props);
                        }
                      }
                      await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                    }
                    await execTx("CD ..", { timeoutMs: 1200, allowSetupPrompt: true });
                  }
                }
              }

              if (patchShowName) {
                cachedPatchMeta = nextPatchMeta;
              }
              if (cachedFtHits > 0 || cachedOffsetHits > 0) {
                console.log(
                  `[SYNC] Incremental cache reused ${cachedFtHits} FixtureType(s), ${cachedOffsetHits} moving head offset(s).`,
                );
              }
              if (subFixturePropsMap.size > 0) {
                console.log(
                  `[SYNC] Patch Pan/Tilt offsets loaded for ${subFixturePropsMap.size}/${count} moving head(s).`,
                );
              }
            }
          }
        } finally {
          if (attemptedEditSetup) {
            await execTx("CD Root", { timeoutMs: 1500, allowSetupPrompt: true });
          }
        }

        // Export Layout 1 only to keep sync fast and predictable.
        const layoutIdsToExport = [{ id: 1, name: "Layout 1" }];

        for (const layInfo of layoutIdsToExport) {
          const layoutTmpName = `vma2_tmp_lay_${layInfo.id}_${syncId}`;
          const layoutFiles = layoutFilesFor(layoutTmpName);
          removeFilesQuietly(layoutFiles);

          const expLayoutRes = ensureAlive(
            await execTx(`Export Layout ${layInfo.id} "${layoutTmpName}" /noconfirm`, 8000),
          );
          if (expLayoutRes.ok) {
            const xml = await waitForAndConsumeXml(layoutFiles, 3500);
            if (xml) {
              const parsed = parseMa2XmlExport(xml);
              if (!showfileName && parsed.showfileName) {
                showfileName = parsed.showfileName;
              }
              exportedLayouts.push({
                id: layInfo.id,
                name: parsed.layoutName || layInfo.name || `Layout ${layInfo.id}`,
                aspectRatio: parsed.aspectRatio,
                fixtures: parsed.fixtures,
                texts: parsed.texts ?? [],
              });
            }
          }
        }

        const presetName = `vma2_tmp_pre_${syncId}`;
        const presetFiles = layoutFilesFor(presetName);
        removeFilesQuietly(presetFiles);
        const expPre = ensureAlive(
          await execTx(`Export Preset 2.1 Thru 2.120 "${presetName}" /noconfirm`, 4000),
        );
        if (expPre.ok) {
          presetsXml = await waitForAndConsumeXml(presetFiles, 2500);
        }

        // Export other preset pools (1=Dimmer, 3=Gobo, 4=Color, 5=Beam, 6=Focus) for encoder preset-name hints
        const extraPools = [
          { pool: 1, tab: "DIMMER" },
          { pool: 3, tab: "GOBO" },
          { pool: 4, tab: "COLOR" },
          { pool: 5, tab: "BEAM" },
          { pool: 6, tab: "FOCUS" },
        ];
        for (const { pool, tab } of extraPools) {
          const pTmp = `vma2_tmp_p${pool}_${syncId}`;
          const pFiles = layoutFilesFor(pTmp);
          removeFilesQuietly(pFiles);
          const pRes = ensureAlive(
            await execTx(`Export Preset ${pool}.1 Thru ${pool}.120 "${pTmp}" /noconfirm`, 2500),
          );
          if (pRes.ok && !pRes.errorMessage && !/\b(empty|not exist|no cue)\b/i.test(pRes.replyLine || "")) {
            const pXml = await waitForAndConsumeXml(pFiles, 800);
            if (pXml) {
              extraPresetXmlByTab[tab] = pXml;
            }
          }
        }

        const groupName = `vma2_tmp_grp_${syncId}`;
        const groupFiles = layoutFilesFor(groupName);
        removeFilesQuietly(groupFiles);
        const expGrp = ensureAlive(
          await execTx(`Export Group 1 Thru 200 "${groupName}" /noconfirm`, 4000),
        );
        if (expGrp.ok) {
          groupsXml = await waitForAndConsumeXml(groupFiles, 2500);
        }
      }

      console.log(
        `[SYNC] XML bytes: patch=${patchXml ? patchXml.length : 0}, ft=${fixtureTypesXml ? fixtureTypesXml.length : 0}, lay=${exportedLayouts.length}`,
      );
      const parsedPatch = patchXml ? parseMa2XmlExport(patchXml) : null;
      const fixtureTypeMap = parseMa2FixtureTypesXml(
        `${patchXml ?? ""}\n${fixtureTypesXml ?? ""}`,
      );
      for (const [key, val] of telnetFixtureTypeMap.entries()) {
        if (!fixtureTypeMap.has(key)) {
          fixtureTypeMap.set(key, val);
        }
      }
      const parsedPresetsXml = presetsXml ? parseMa2XmlExport(presetsXml) : null;
      const parsedGroupsXml = groupsXml ? parseMa2XmlExport(groupsXml) : null;
      const presetsByTab = {};
      if (parsedPresetsXml?.presets?.length) {
        presetsByTab.POSITION = parsedPresetsXml.presets;
      }
      for (const [tab, xml] of Object.entries(extraPresetXmlByTab)) {
        const parsedPool = parseMa2XmlExport(xml);
        if (parsedPool.presets.length > 0) {
          presetsByTab[tab] = parsedPool.presets;
        }
      }

      if (!showfileName) {
        showfileName =
          parsedPatch?.showfileName ??
          parsedPresetsXml?.showfileName ??
          parsedGroupsXml?.showfileName ??
          null;
      }

      const mergePatchNames = (fixList) => {
        if (!parsedPatch || parsedPatch.patchNames.size === 0) return fixList;
        return fixList.map((f) => {
          const compositeKey = `${f.kind ?? "fixture"}:${f.id}`;
          const meta = parsedPatch.patchNames.get(compositeKey);
          if (!meta) return f;
          const ftKey = meta.fixtureType
            ? meta.fixtureType.replace(/^\d+\s+/, "").trim().toLowerCase()
            : "";
          let dmxChannels =
            (meta.fixtureTypeNo
              ? fixtureTypeMap.get(`#${meta.fixtureTypeNo}`)
              : undefined) ??
            (ftKey ? fixtureTypeMap.get(ftKey) : undefined);
          if (!dmxChannels && ftKey) {
            for (const [key, val] of fixtureTypeMap.entries()) {
              if (!key.startsWith("#") && ftKey.startsWith(key)) {
                dmxChannels = val;
                break;
              }
            }
          }
          const subProps = subFixturePropsMap.get(compositeKey);
          const panOffset = subProps?.panOffset ?? meta.panOffset;
          const tiltOffset = subProps?.tiltOffset ?? meta.tiltOffset;
          const panDmxInvert = subProps?.panDmxInvert ?? meta.panDmxInvert;
          const tiltDmxInvert = subProps?.tiltDmxInvert ?? meta.tiltDmxInvert;
          const panTiltSwap = subProps?.panTiltSwap ?? meta.panTiltSwap;
          return {
            ...f,
            name: meta.name,
            layer: meta.layer,
            fixtureType: meta.fixtureType,
            ...(meta.dmxUniverse ? { dmxUniverse: meta.dmxUniverse } : {}),
            ...(meta.dmxAddress ? { dmxAddress: meta.dmxAddress } : {}),
            ...(dmxChannels ? { dmxChannels } : {}),
            ...(panOffset ? { panOffset } : {}),
            ...(tiltOffset ? { tiltOffset } : {}),
            ...(panDmxInvert ? { panDmxInvert: true } : {}),
            ...(tiltDmxInvert ? { tiltDmxInvert: true } : {}),
            ...(panTiltSwap ? { panTiltSwap: true } : {}),
          };
        });
      };

      let layoutsWithFixtures = exportedLayouts.map((lay) => ({
        ...lay,
        fixtures: mergePatchNames(lay.fixtures),
      }));

      const populatedLayouts = layoutsWithFixtures.filter(
        (l) => l.fixtures.length > 0,
      );
      if (populatedLayouts.length > 0) {
        layoutsWithFixtures = populatedLayouts;
        layoutsOk = true;
      } else if (parsedPatch && parsedPatch.fixtures.length > 0) {
        layoutsWithFixtures = [
          {
            id: 1,
            name: "Patched Fixtures",
            aspectRatio: parsedPatch.aspectRatio,
            fixtures: parsedPatch.fixtures,
            texts: [],
          },
        ];
        layoutsOk = true;
      }

      const primaryLayout = layoutsWithFixtures[0] ?? null;
      const fixtures = primaryLayout?.fixtures ?? [];
      const layoutFixKeys = new Set(
        fixtures.map((f) => `${f.kind ?? "fixture"}:${f.id}`),
      );
      const offLayoutStubs = [];
      if (parsedPatch && parsedPatch.patchNames.size > 0) {
        for (const [compositeKey, meta] of parsedPatch.patchNames.entries()) {
          if (layoutFixKeys.has(compositeKey)) continue;
          offLayoutStubs.push({
            id: meta.id,
            kind: meta.kind,
            name: meta.name,
            x: 0,
            y: 0,
          });
        }
      }
      const patchFixtures = mergePatchNames(offLayoutStubs);

      // 2. Fallback to Telnet `List` over LAN when local XML export isn't accessible
      let textFixtures = [];
      let groups = parsedGroupsXml?.groups ?? [];
      let presets = parsedPresetsXml?.presets ?? [];
      if (parsedGroupsXml) groupsOk = true;
      if (parsedPresetsXml) presetsOk = true;

      const layouts =
        layoutsWithFixtures.length > 0
          ? layoutsWithFixtures.slice(0, 1)
          : listedLayouts.filter((l) => l.id === 1);

      if (fixtures.length === 0) {
        const fixRes = ensureAlive(await execTx("List Fixture 1 Thru 9999", 3500));
        if (fixRes.ok) {
          textFixtures = parseMa2ListLines(
            "fixture",
            fixRes.rawOutput ?? fixRes.replyLine,
          );
          if (textFixtures.length > 0) layoutsOk = true;
        }
      }
      if (!groupsOk) {
        const grpRes = ensureAlive(await execTx("List Group 1 Thru 200", 2500));
        if (grpRes.ok) {
          groups = parseMa2ListLines(
            "group",
            grpRes.rawOutput ?? grpRes.replyLine,
          );
          groupsOk = true;
        }
      }
      if (!presetsOk) {
        const preRes = ensureAlive(await execTx("List Preset 2.1 Thru 2.120", 2500));
        if (preRes.ok) {
          presets = parseMa2ListLines(
            "preset",
            preRes.rawOutput ?? preRes.replyLine,
          );
          presetsOk = true;
        }
      }

      if (primaryLayout && primaryLayout.fixtures.length > 0) {
        const withAddr = primaryLayout.fixtures.filter((f) => Boolean(f.dmxAddress)).length;
        const withCh = primaryLayout.fixtures.filter((f) => Boolean(f.dmxChannels)).length;
        console.log(
          `[SYNC] DMX map: ${withAddr}/${primaryLayout.fixtures.length} patched addr, ${withCh}/${primaryLayout.fixtures.length} FixtureType mapped (${fixtureTypeMap.size} types)`,
        );
      }

      const varRes = ensureAlive(await execTx("ListVar", 2000));
      const activePages = varRes.ok
        ? parseListVarPages(varRes.rawOutput ?? varRes.replyLine)
        : {};

      // Always read fresh per-attribute EncoderResolution from grandMA2 (bypasses fixture-type cache
      // so Re-sync reflects any Normal / Fine / Ultra changes made directly on the console).
      try {
        const resAll = await execTx("List Attribute *", { timeoutMs: 2500 });
        if (resAll.ok && resAll.rawOutput) {
          Object.assign(
            encoderResolutions,
            parseMa2AttributeEncoderResolutions(resAll.rawOutput),
          );
        }
        if (!encoderResolutions.PAN || !encoderResolutions.TILT) {
          for (const attr of ["Pan", "Tilt"]) {
            const key = attr.toUpperCase();
            if (encoderResolutions[key]) continue;
            const r = await execTx(`List Attribute "${attr}"`, { timeoutMs: 1500 });
            if (r.ok && r.rawOutput) {
              const parsed = parseMa2AttributeEncoderResolution(r.rawOutput);
              if (parsed) encoderResolutions[key] = parsed;
            }
          }
        }
        if (encoderResolutions.PAN || encoderResolutions.TILT) {
          console.log(
            `[SYNC] EncoderResolution: PAN=${encoderResolutions.PAN ?? "?"}, TILT=${encoderResolutions.TILT ?? "?"}`,
          );
        }
      } catch {
        // non-fatal best-effort metadata
      }

      return {
        ok: true,
        syncMode:
          exportedLayouts.length > 0 || patchXml
            ? "xml-export"
            : "telnet-list",
        ma2Version: status.ma2Version,
        showfileName,
        layoutsOk,
        groupsOk,
        presetsOk,
        fixtures,
        patchFixtures,
        textFixtures,
        groups,
        presets,
        presetsByTab,
        layouts,
        activePages,
        ...(Object.keys(encoderResolutions).length > 0 ? { encoderResolutions } : {}),
      };
    } catch (err) {
      if (err instanceof Error && err.message === "DISCONNECTED_MID_SYNC") {
        return {
          ok: false,
          errorMessage: "Koneksi Telnet terputus saat proses sync.",
        };
      }
      return {
        ok: false,
        errorMessage:
          err instanceof Error ? err.message : "Sync gagal karena kesalahan server.",
      };
    }
  }).finally(() => {
    inFlightSyncPromise = null;
  });

  const syncResult = await inFlightSyncPromise;
  if (syncResult?.ok) {
    cachedShowfile = syncResult;
    cachedShowfileAt = Date.now();
    cachedShowfileVersion += 1;
    console.log(
      `[SYNC] OK (${syncResult.syncMode}): ${syncResult.fixtures?.length ?? 0} Fix, ${syncResult.groups?.length ?? 0} Grp, ${syncResult.presets?.length ?? 0} Pos (cached v${cachedShowfileVersion})`,
    );
  } else {
    console.log(`[SYNC] Gagal: ${syncResult?.errorMessage ?? "unknown error"}`);
  }
  return syncResult;
}

export async function handleTelnetApi(req, res) {
  const fullUrl = req.url || "";
  const urlPath = fullUrl.split("?")[0];
  const isMetaOnly = /[?&]meta=1(?:&|$)/.test(fullUrl);
  if (urlPath !== "/api/telnet" && urlPath !== "/api/showfile") {
    return false;
  }

  const auth = isAuthorizedRequest(req);
  if (!auth.ok) {
    sendJson(res, auth.status, {
      ok: false,
      authRequired: Boolean(auth.authRequired),
      errorMessage: auth.error,
    });
    return true;
  }

  if (urlPath === "/api/showfile") {
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, errorMessage: "Method not allowed." });
      return true;
    }
    sendJson(res, 200, {
      ok: true,
      available: cachedShowfile !== null,
      syncing: inFlightSyncPromise !== null,
      cachedAt: cachedShowfileAt,
      version: cachedShowfileVersion,
      buildId: process.env.VMA2_BUILD_ID || null,
      showfileName: cachedShowfile?.showfileName ?? null,
      fixtureCount: cachedShowfile?.fixtures?.length ?? 0,
      patchFixtureCount: cachedShowfile?.patchFixtures?.length ?? 0,
      groupCount: cachedShowfile?.groups?.length ?? 0,
      presetCount: cachedShowfile?.presets?.length ?? 0,
      ...(isMetaOnly ? {} : { showfile: cachedShowfile }),
    });
    return true;
  }

  if (req.method === "GET") {
    sendJson(res, 200, {
      ...getTelnetStatus(),
    });
    return true;
  }

  if (req.method === "POST") {
    const contentType = (req.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      sendJson(res, 415, {
        ok: false,
        errorMessage: "Content-Type harus application/json.",
      });
      return true;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const isTooLarge =
        err && typeof err === "object" && "code" in err && err.code === "PAYLOAD_TOO_LARGE";
      if (isTooLarge) {
        res.setHeader("Connection", "close");
      }
      sendJson(res, isTooLarge ? 413 : 400, {
        ok: false,
        errorMessage:
          err instanceof Error ? err.message : "Payload tidak valid.",
      });
      return true;
    }

    if (!body || typeof body !== "object") {
      sendJson(res, 400, {
        ok: false,
        errorMessage: "Payload JSON harus berupa objek.",
      });
      return true;
    }

    if (body.action === "connect") {
      const host = validateTelnetHost(String(body.host ?? "127.0.0.1"));
      const port = validateTelnetPort(body.port ?? 30000);
      if (!host) {
        sendJson(res, 400, {
          ok: false,
          state: "failed",
          lastError: "Alamat Host / IP grandMA2 tidak valid.",
          errorMessage: "Alamat Host / IP grandMA2 tidak valid.",
        });
        return true;
      }
      if (port === null) {
        sendJson(res, 400, {
          ok: false,
          state: "failed",
          lastError: "Port harus berupa angka bulat antara 1 dan 65535.",
          errorMessage: "Port harus berupa angka bulat antara 1 dan 65535.",
        });
        return true;
      }

      const status = await connectTelnet({
        host,
        port,
        username: String(body.username ?? "administrator"),
        password: String(body.password ?? ""),
      });
      if (status.state === "connected") {
        manuallyDisconnected = false;
        cachedShowfile = null;
        cachedShowfileAt = 0;
        cachedPatchMeta = null;
        console.log(
          `[TELNET] Terhubung ke ${host}:${port} (${status.prompt}${status.ma2Version ? `, MA2 v${status.ma2Version}` : ""})`,
        );
        console.log("[SYNC] Auto-sync started on connect.");
        void runShowfileSync().catch(() => {
          // non-fatal background sync error already logged inside runShowfileSync
        });
      } else {
        console.log(
          `[TELNET] Gagal konek ke ${host}:${port}: ${status.lastError || status.state}`,
        );
      }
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
      manuallyDisconnected = true;
      cachedShowfile = null;
      cachedShowfileAt = 0;
      cachedPatchMeta = null;
      const status = disconnectTelnet();
      console.log("[TELNET] Koneksi diputuskan.");
      sendJson(res, 200, { ok: true, ...status });
      return true;
    }

    if (body.action === "exec") {
      const result = await execTelnetCommand(String(body.command ?? ""));
      sendJson(res, 200, {
        ...result,
        plainError: result.errorMessage
          ? translateTelnetErrorToPlainLanguage(result.errorMessage)
          : undefined,
      });
      return true;
    }

    if (body.action === "sync") {
      const syncResult = await runShowfileSync();
      sendJson(res, 200, syncResult);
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
