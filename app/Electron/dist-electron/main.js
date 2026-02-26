var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { app, BrowserWindow } from "electron";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path$1 from "node:path";
import { spawn, execFile } from "child_process";
import fs$1 from "node:fs";
import * as fs from "fs";
import * as path from "path";
const jsonl = (obj) => JSON.stringify(obj) + "\n";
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
      if (line.trim()) out.push(line);
    }
    return out;
  }
}
class UnityLauncher {
  constructor(handlers = {}) {
    __publicField(this, "child", null);
    __publicField(this, "status", "stopped");
    __publicField(this, "outBuf", new LineBuffer());
    __publicField(this, "errBuf", new LineBuffer());
    __publicField(this, "logOut", null);
    __publicField(this, "logErr", null);
    this.handlers = handlers;
  }
  setStatus(status, reason) {
    var _a, _b;
    this.status = status;
    (_b = (_a = this.handlers).onStatus) == null ? void 0 : _b.call(_a, { status, reason });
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
    this.setStatus("starting");
    this.child = spawn(unityExePath, [], {
      cwd: path.dirname(unityExePath),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: false
    });
    (_b = (_a = this.handlers).onLog) == null ? void 0 : _b.call(_a, `[launcher] started pid=${this.child.pid} exe=${unityExePath}`);
    this.child.stdout.on("data", (chunk) => {
      var _a2, _b2, _c, _d, _e;
      (_a2 = this.logOut) == null ? void 0 : _a2.write(chunk);
      for (const line of this.outBuf.push(chunk)) {
        (_c = (_b2 = this.handlers).onLog) == null ? void 0 : _c.call(_b2, `[unity:stdout] ${line}`);
        const msg = this.tryParse(line);
        if (msg) {
          if (msg.type === "event" && msg.name === "ready") this.setStatus("ready");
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
      this.setStatus("stopped");
      this.cleanup();
    });
    this.child.on("error", (err) => {
      var _a2, _b2;
      (_b2 = (_a2 = this.handlers).onLog) == null ? void 0 : _b2.call(_a2, `[launcher] error ${String(err)}`);
      this.setStatus("error", "spawn error");
      this.cleanup();
    });
  }
  send(cmd) {
    var _a, _b;
    if (!this.child) throw new Error("Unity not running");
    this.child.stdin.write(jsonl(cmd), "utf8");
    (_b = (_a = this.handlers).onLog) == null ? void 0 : _b.call(_a, `[launcher] -> unity ${JSON.stringify(cmd)}`);
  }
  async stop(timeoutMs = 2e3) {
    var _a, _b, _c, _d;
    if (!this.child) return;
    const child = this.child;
    const pid = child.pid;
    try {
      this.send({ type: "quit", id: `quit-${Date.now()}` });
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
  tryParse(line) {
    try {
      return JSON.parse(line);
    } catch {
      return null;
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
console.log("Node works:", typeof spawn === "function");
createRequire(import.meta.url);
const __dirname$1 = path$1.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path$1.join(__dirname$1, "..");
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
const MAIN_DIST = path$1.join(process.env.APP_ROOT, "dist-electron");
const RENDERER_DIST = path$1.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path$1.join(process.env.APP_ROOT, "public") : RENDERER_DIST;
let win = null;
let unityLauncher = null;
function getUnityExePath() {
  const repoRoot = path$1.resolve(process.cwd(), "..", "..");
  const base = path$1.join(repoRoot, "build", "Unity");
  console.log(base);
  if (process.platform === "win32") {
    return path$1.join(base, "Windows", "Unity-Electron.exe");
  }
  return path$1.join(base, "Linux", "Unity-Electron.x86_64");
}
function autoStartUnity() {
  if (!unityLauncher) return;
  const exe = getUnityExePath();
  const exists = fs$1.existsSync(exe);
  console.log(`[main] autoStartUnity exe=${exe} exists=${exists}`);
  win == null ? void 0 : win.webContents.send("unity:log", `[main] autoStartUnity exe=${exe} exists=${exists}`);
  if (!exists) {
    win == null ? void 0 : win.webContents.send("unity:status", { status: "error", reason: "Unity exe not found" });
    return;
  }
  try {
    unityLauncher.start(exe);
    setTimeout(() => {
      const cmd = { type: "ping", id: `ping-${Date.now()}` };
      try {
        unityLauncher == null ? void 0 : unityLauncher.send(cmd);
      } catch (e) {
        win == null ? void 0 : win.webContents.send("unity:log", `[main] auto ping failed: ${String(e)}`);
      }
    }, 800);
  } catch (e) {
    win == null ? void 0 : win.webContents.send("unity:log", `[main] unityLauncher.start throw: ${String(e)}`);
    win == null ? void 0 : win.webContents.send("unity:status", { status: "error", reason: "start throw" });
  }
}
function createWindow() {
  win = new BrowserWindow({
    icon: path$1.join(process.env.VITE_PUBLIC, "electron-vite.svg"),
    webPreferences: {
      preload: path$1.join(__dirname$1, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  unityLauncher = new UnityLauncher({
    onStatus: (s) => win == null ? void 0 : win.webContents.send("unity:status", s),
    onMessage: (m) => win == null ? void 0 : win.webContents.send("unity:message", m),
    onLog: (line) => win == null ? void 0 : win.webContents.send("unity:log", line)
  });
  win.webContents.on("did-finish-load", () => {
    win == null ? void 0 : win.webContents.send("main-process-message", (/* @__PURE__ */ new Date()).toLocaleString());
    autoStartUnity();
  });
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path$1.join(RENDERER_DIST, "index.html"));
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
