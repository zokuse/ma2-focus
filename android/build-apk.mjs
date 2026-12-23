/* global process, console */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(__dirname, "dist");
const isDebug = process.argv.includes("--debug");
const buildVariant = isDebug ? "debug" : "release";
const gradleTask = isDebug ? ":app:assembleDebug" : ":app:assembleRelease";

function findJavaHome() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, "bin"))) {
    return process.env.JAVA_HOME;
  }
  if (process.platform === "win32") {
    const adoptiumRoot = "C:\\Program Files\\Eclipse Adoptium";
    if (fs.existsSync(adoptiumRoot)) {
      const jdk = fs
        .readdirSync(adoptiumRoot)
        .filter((d) => d.startsWith("jdk-17"))
        .sort()
        .reverse()[0];
      if (jdk) return path.join(adoptiumRoot, jdk);
    }
  }
  return null;
}

function findAndroidHome() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Android", "Sdk")
      : path.join(os.homedir(), "Android", "Sdk"),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

function formatSize(filePath) {
  const bytes = fs.statSync(filePath).size;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

try {
  const javaHome = findJavaHome();
  const androidHome = findAndroidHome();

  if (!javaHome) {
    throw new Error("JAVA_HOME (JDK 17) not found. Install Eclipse Temurin JDK 17 first.");
  }
  if (!androidHome) {
    throw new Error("ANDROID_HOME (Android SDK) not found.");
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const version = pkg.version || "1.0.0";
  const hasReleaseKeystore = fs.existsSync(path.join(__dirname, "keystore.properties"));

  console.log(`Building MA2 Focus Android APK (${buildVariant}, v${version})...`);
  if (!isDebug && !hasReleaseKeystore) {
    console.log(
      "[INFO] android/keystore.properties not found — falling back to debug signing.",
    );
  }

  const env = {
    ...process.env,
    JAVA_HOME: javaHome,
    ANDROID_HOME: androidHome,
    ANDROID_SDK_ROOT: androidHome,
  };

  if (process.platform === "win32") {
    execFileSync("cmd.exe", ["/d", "/s", "/c", "gradlew.bat", gradleTask, "--no-daemon"], {
      cwd: __dirname,
      stdio: "inherit",
      env,
    });
  } else {
    execFileSync("./gradlew", [gradleTask, "--no-daemon"], {
      cwd: __dirname,
      stdio: "inherit",
      env,
    });
  }

  const apkDir = path.join(__dirname, "app", "build", "outputs", "apk", buildVariant);
  const apkName = isDebug ? "app-debug.apk" : "app-release.apk";
  const sourceApk = path.join(apkDir, apkName);
  if (!fs.existsSync(sourceApk)) {
    throw new Error(`APK output not found: ${sourceApk}`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const targetName = isDebug
    ? `MA2-Focus-v${version}-debug.apk`
    : `MA2-Focus-v${version}.apk`;
  const targetApk = path.join(outDir, targetName);
  fs.copyFileSync(sourceApk, targetApk);

  console.log(`\nSuccess! APK ready to install: ${targetApk} (${formatSize(targetApk)})`);
} catch (err) {
  console.error("\n[BUILD APK FAILED]", err instanceof Error ? err.message : err);
  process.exit(1);
}
