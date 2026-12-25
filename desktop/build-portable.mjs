/* global process, console */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(__dirname, "dist");
const stagingDir = path.join(__dirname, ".staging");
const runtimeDir = path.join(stagingDir, "runtime");

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, {
    cwd: rootDir,
    stdio: "inherit",
    ...opts,
  });
}

function findEsbuildBin() {
  const directCandidates = [
    path.join(
      rootDir,
      "node_modules",
      "vite",
      "node_modules",
      "@esbuild",
      "win32-x64",
      "esbuild.exe",
    ),
    path.join(rootDir, "node_modules", "@esbuild", "win32-x64", "esbuild.exe"),
  ];
  for (const c of directCandidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("esbuild.exe tidak ditemukan di node_modules.");
}

function findCscCompiler() {
  const candidates = [
    "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe",
    "C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Windows .NET Framework compiler (csc.exe) tidak ditemukan.");
}

function formatSize(filePath) {
  const bytes = fs.statSync(filePath).size;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

try {
  console.log("1/5 Building React frontend (vite build)...");
  run("cmd.exe", ["/d", "/s", "/c", "npm run build"]);

  console.log("2/5 Preparing staging folder...");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(runtimeDir, { recursive: true });

  console.log("3/5 Bundling server + TypeScript libs into server.cjs...");
  const esbuildExe = findEsbuildBin();
  const serverOut = path.join(runtimeDir, "server.cjs");
  run(esbuildExe, [
    "server.mjs",
    "--bundle",
    "--platform=node",
    "--format=cjs",
    "--target=node22",
    "--log-override:empty-import-meta=silent",
    `--outfile=${serverOut}`,
  ]);

  fs.cpSync(path.join(rootDir, "dist"), path.join(runtimeDir, "dist"), {
    recursive: true,
  });
  fs.copyFileSync(process.execPath, path.join(runtimeDir, "node.exe"));

  console.log("4/5 Compressing runtime payload into embedded zip...");
  const payloadZip = path.join(stagingDir, "payload.zip");
  const psScript = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${runtimeDir.replace(/'/g, "''")}', '${payloadZip.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`;
  run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psScript]);

  const zipHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(payloadZip))
    .digest("hex")
    .slice(0, 12);
  const buildIdFile = path.join(stagingDir, "build-id.txt");
  fs.writeFileSync(buildIdFile, zipHash, "utf8");

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const rawVersion = String(pkg.version || "1.0.0").replace(/^v/i, "");
  const numericParts = rawVersion.split(".").map((n) => parseInt(n, 10) || 0);
  while (numericParts.length < 4) numericParts.push(0);
  const winFileVersion = numericParts.slice(0, 4).join(".");
  const versionFile = path.join(stagingDir, "version.txt");
  fs.writeFileSync(versionFile, `v${rawVersion}`, "utf8");

  const assemblyInfoFile = path.join(stagingDir, "AssemblyInfo.cs");
  fs.writeFileSync(
    assemblyInfoFile,
    [
      "using System.Reflection;",
      "using System.Runtime.InteropServices;",
      '[assembly: AssemblyTitle("MA2 Focus Server")]',
      '[assembly: AssemblyDescription("FOH Remote Server for grandMA2 onPC")]',
      '[assembly: AssemblyConfiguration("")]',
      '[assembly: AssemblyCompany("zokuse")]',
      '[assembly: AssemblyProduct("MA2 Focus Server")]',
      '[assembly: AssemblyCopyright("Copyright (c) 2026 zokuse")]',
      '[assembly: AssemblyTrademark("")]',
      '[assembly: ComVisible(false)]',
      `[assembly: AssemblyVersion("${winFileVersion}")]`,
      `[assembly: AssemblyFileVersion("${winFileVersion}")]`,
      `[assembly: AssemblyInformationalVersion("${rawVersion}")]`,
      "",
    ].join("\r\n"),
    "utf8",
  );

  console.log("5/5 Compiling single standalone MA2-Focus-Server.exe...");
  const csc = findCscCompiler();
  const csFile = path.join(__dirname, "Vma2Tray.cs");
  const iconFile = path.join(__dirname, "icon.ico");
  const exeOut = path.join(outDir, "MA2-Focus-Server.exe");
  const cscArgs = [
    "/nologo",
    "/target:winexe",
    "/optimize+",
    `/out:${exeOut}`,
    `/resource:${payloadZip},Vma2Payload.zip`,
    `/resource:${buildIdFile},Vma2BuildId.txt`,
    `/resource:${versionFile},Vma2Version.txt`,
  ];
  if (fs.existsSync(iconFile)) {
    cscArgs.push(`/win32icon:${iconFile}`);
    cscArgs.push(`/resource:${iconFile},Vma2App.ico`);
  }
  cscArgs.push(
    "/r:System.dll",
    "/r:System.Drawing.dll",
    "/r:System.IO.Compression.dll",
    "/r:System.IO.Compression.FileSystem.dll",
    "/r:System.Windows.Forms.dll",
    assemblyInfoFile,
    csFile,
  );
  run(csc, cscArgs);

  const exeSha256 = crypto
    .createHash("sha256")
    .update(fs.readFileSync(exeOut))
    .digest("hex");
  console.log("\n=== SINGLE-FILE EXE BUILD COMPLETE ===");
  console.log(`File    : ${exeOut} (${formatSize(exeOut)})`);
  console.log(`Version : v${rawVersion}`);
  console.log(`Payload : ${formatSize(payloadZip)} (build ${zipHash})`);
  console.log(`SHA-256 : ${exeSha256}`);
  console.log("\nCopy the single file MA2-Focus-Server.exe to any grandMA2 onPC PC and double-click!");
} finally {
  fs.rmSync(stagingDir, { recursive: true, force: true });
}
