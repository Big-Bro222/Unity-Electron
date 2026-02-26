var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { ipcMain, app, BrowserWindow } from "electron";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as path from "node:path";
import path__default from "node:path";
import * as fs from "node:fs";
import fs__default from "node:fs";
import { spawn, execFile } from "node:child_process";
class LineBuffer {
  constructor() {
    __publicField(this, "buf", "");
  }
  push(chunk) {
    this.buf += chunk.toString();
    const out = [];
    while (true) {
      const i = this.buf.indexOf("\n");
      if (i < 0) break;
      const line = this.buf.slice(0, i).replace(/\r$/, "");
      this.buf = this.buf.slice(i + 1);
      if (line.trim().length > 0) out.push(line);
    }
    return out;
  }
}
function safeJsonParse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}
function isReadyEvent(m) {
  if (!m || typeof m !== "object") return false;
  if (m.type !== "event") return false;
  return String(m.name).toLowerCase() === "ready";
}
class UnityLauncher {
  constructor(handlers = {}) {
    __publicField(this, "child", null);
    __publicField(this, "status", { status: "stopped" });
    __publicField(this, "outBuf", new LineBuffer());
    __publicField(this, "errBuf", new LineBuffer());
    __publicField(this, "logOut", null);
    __publicField(this, "logErr", null);
    this.handlers = handlers;
  }
  setStatus(next) {
    var _a, _b;
    this.status = next;
    (_b = (_a = this.handlers).onStatus) == null ? void 0 : _b.call(_a, next);
  }
  start(unityExePath) {
    var _a, _b;
    if (this.child) return;
    const repoRoot = path.resolve(process.cwd(), "..", "..");
    const logDir = path.join(repoRoot, "logs", "unity");
    fs.mkdirSync(logDir, { recursive: true });
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    this.logOut = fs.createWriteStream(path.join(logDir, `unity_${stamp}.out.log`), { flags: "a" });
    this.logErr = fs.createWriteStream(path.join(logDir, `unity_${stamp}.err.log`), { flags: "a" });
    this.setStatus({ status: "starting" });
    const args = ["-logFile", "-"];
    this.child = spawn(unityExePath, args, {
      cwd: path.dirname(unityExePath),
      stdio: ["pipe", "pipe", "pipe"],
      // ✅ stdin 必须 pipe
      windowsHide: false
    });
    (_b = (_a = this.handlers).onLog) == null ? void 0 : _b.call(_a, `[launcher] started pid=${this.child.pid} exe=${unityExePath}`);
    this.child.stdin.on("error", (e) => {
      var _a2, _b2;
      (_b2 = (_a2 = this.handlers).onLog) == null ? void 0 : _b2.call(_a2, `[launcher] stdin error: ${String(e)}`);
    });
    this.child.stdout.on("data", (chunk) => {
      var _a2, _b2, _c, _d, _e;
      (_a2 = this.logOut) == null ? void 0 : _a2.write(chunk);
      for (const line of this.outBuf.push(chunk)) {
        (_c = (_b2 = this.handlers).onLog) == null ? void 0 : _c.call(_b2, `[unity:stdout] ${line}`);
        const msg = safeJsonParse(line);
        if (msg) {
          if (isReadyEvent(msg)) this.setStatus({ status: "ready" });
          (_e = (_d = this.handlers).onMessage) == null ? void 0 : _e.call(_d, msg);
        }
      }
    });
    this.child.stderr.on("data", (chunk) => {
      var _a2, _b2, _c;
      (_a2 = this.logErr) == null ? void 0 : _a2.write(chunk);
      for (const line of this.errBuf.push(chunk)) {
        (_c = (_b2 = this.handlers).onLog) == null ? void 0 : _c.call(_b2, `[unity:stderr] ${line}`);
      }
    });
    this.child.on("exit", (code, signal) => {
      var _a2, _b2;
      (_b2 = (_a2 = this.handlers).onLog) == null ? void 0 : _b2.call(_a2, `[launcher] exit code=${code} signal=${signal}`);
      this.setStatus({ status: "stopped" });
      this.cleanup();
    });
    this.child.on("error", (err) => {
      var _a2, _b2;
      (_b2 = (_a2 = this.handlers).onLog) == null ? void 0 : _b2.call(_a2, `[launcher] error ${String(err)}`);
      this.setStatus({ status: "error", reason: String(err) });
      this.cleanup();
    });
  }
  /** ✅ critical: always newline-terminate, because Unity uses ReadLine() */
  send(cmd) {
    var _a, _b;
    if (!this.child) throw new Error("Unity not running");
    const json = JSON.stringify(cmd);
    const line = json + "\n";
    this.child.stdin.write(line, "utf8");
    (_b = (_a = this.handlers).onLog) == null ? void 0 : _b.call(_a, `[launcher] -> unity ${json}`);
  }
  async stop(timeoutMs = 2e3) {
    var _a, _b, _c, _d;
    if (!this.child) return;
    const child = this.child;
    const pid = child.pid;
    try {
      this.send({
        type: "command",
        name: "Quit",
        id: `quit-${Date.now()}`
      });
    } catch {
    }
    await new Promise((resolve) => {
      const t = setTimeout(resolve, timeoutMs);
      child.once("exit", () => {
        clearTimeout(t);
        resolve();
      });
    });
    if (!this.child) return;
    (_b = (_a = this.handlers).onLog) == null ? void 0 : _b.call(_a, "[launcher] kill fallback");
    if (!pid) {
      try {
        this.child.kill();
      } catch {
      }
      return;
    }
    if (process.platform === "win32") {
      await new Promise((resolve) => {
        execFile("taskkill", ["/PID", String(pid), "/T", "/F"], (err, stdout, stderr) => {
          var _a2, _b2, _c2, _d2, _e, _f;
          if (stdout) (_b2 = (_a2 = this.handlers).onLog) == null ? void 0 : _b2.call(_a2, `[taskkill] ${stdout.trim()}`);
          if (stderr) (_d2 = (_c2 = this.handlers).onLog) == null ? void 0 : _d2.call(_c2, `[taskkill:err] ${stderr.trim()}`);
          if (err) (_f = (_e = this.handlers).onLog) == null ? void 0 : _f.call(_e, `[taskkill:error] ${String(err)}`);
          resolve();
        });
      });
    } else {
      try {
        child.kill("SIGKILL");
      } catch (e) {
        (_d = (_c = this.handlers).onLog) == null ? void 0 : _d.call(_c, `[launcher] SIGKILL failed: ${String(e)}`);
        try {
          child.kill();
        } catch {
        }
      }
    }
  }
  cleanup() {
    var _a, _b;
    this.child = null;
    (_a = this.logOut) == null ? void 0 : _a.end();
    (_b = this.logErr) == null ? void 0 : _b.end();
    this.logOut = null;
    this.logErr = null;
  }
}
console.log("Node works");
createRequire(import.meta.url);
const __dirname$1 = path__default.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path__default.join(__dirname$1, "..");
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
const MAIN_DIST = path__default.join(process.env.APP_ROOT, "dist-electron");
const RENDERER_DIST = path__default.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path__default.join(process.env.APP_ROOT, "public") : RENDERER_DIST;
let win = null;
let unityLauncher = null;
ipcMain.handle("unity:setRotateSpeed", async (_e, speed) => {
  if (!unityLauncher) return { ok: false };
  unityLauncher.send({
    type: "command",
    name: "SetRotateSpeed",
    id: crypto.randomUUID(),
    payload: { speed }
  });
  return { ok: true };
});
function getUnityExePath() {
  const repoRoot = path__default.resolve(process.cwd(), "..", "..");
  const base = path__default.join(repoRoot, "build", "Unity");
  if (process.platform === "win32") {
    return path__default.join(base, "Windows", "Unity-Electron.exe");
  }
  return path__default.join(base, "Linux", "Unity-Electron.x86_64");
}
function autoStartUnity() {
  if (!unityLauncher) return;
  const exe = getUnityExePath();
  const exists = fs__default.existsSync(exe);
  console.log(`[main] Unity path: ${exe} exists=${exists}`);
  if (!exists) {
    console.error("Unity exe not found");
    return;
  }
  unityLauncher.start(exe);
}
function createWindow() {
  win = new BrowserWindow({
    icon: path__default.join(process.env.VITE_PUBLIC, "electron-vite.svg"),
    webPreferences: {
      preload: path__default.join(__dirname$1, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  unityLauncher = new UnityLauncher({
    onStatus: (s) => {
      console.log("STATUS:", s);
      win == null ? void 0 : win.webContents.send("unity:status", s);
    },
    onLog: (line) => {
      console.log(line);
      win == null ? void 0 : win.webContents.send("unity:log", line);
    },
    onMessage: (m) => {
      console.log("MESSAGE:", m);
      win == null ? void 0 : win.webContents.send("unity:message", m);
      if (m.type === "event" && m.name === "Ready") {
        const cmd = {
          type: "command",
          name: "Ping",
          id: crypto.randomUUID()
        };
        unityLauncher == null ? void 0 : unityLauncher.send(cmd);
      }
      if (m.type === "response" && m.ok === true) {
        unityLauncher == null ? void 0 : unityLauncher.send({
          type: "command",
          name: "SetRotateSpeed",
          id: crypto.randomUUID(),
          payload: { speed: 2.5 }
        });
      }
    }
  });
  win.webContents.on("did-finish-load", () => {
    win == null ? void 0 : win.webContents.send("main-process-message", (/* @__PURE__ */ new Date()).toLocaleString());
    autoStartUnity();
  });
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path__default.join(RENDERER_DIST, "index.html"));
  }
}
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
    win = null;
  }
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
app.on("before-quit", async (e) => {
  if (!unityLauncher) return;
  e.preventDefault();
  try {
    await unityLauncher.stop();
  } finally {
    app.exit(0);
  }
});
app.whenReady().then(createWindow);
export {
  MAIN_DIST,
  RENDERER_DIST,
  VITE_DEV_SERVER_URL
};
