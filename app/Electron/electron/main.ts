import { app, BrowserWindow, ipcMain } from "electron";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "child_process";
import { UnityLauncher } from "../src/main/unityLauncher" // ✅ 正确：同目录 main 下
import type { ElectronToUnity } from "../../../shared/protocol/m0"; // ✅ 关键修正：退4级

console.log("Node works:", typeof spawn === "function");

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.env.APP_ROOT = path.join(__dirname, "..");

// 🚧 Use ['ENV_NAME'] avoid vite:define plugin - Vite@2.x
export const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
export const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
export const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, "public")
  : RENDERER_DIST;

let win: BrowserWindow | null = null;

// -------------------------
// ✅ UnityLauncher wiring
// -------------------------
let unityLauncher: UnityLauncher | null = null;

function getUnityExePath(): string {
  // 从 app/Electron 推到 repo root: Unity-Electron/
  const repoRoot = path.resolve(process.cwd(), "..", "..");

  // ✅ 先给一个推荐路径：tools/unity_build/...
  // 你也可以先临时写死到你本机 Unity build 的输出位置
  return path.join(repoRoot, "Build", "Unity", "Linux", "MyUnityApp.x86_64");
  // Windows: return path.join(repoRoot, "tools", "unity_build", "Windows", "MyUnityApp.exe");
}

function createWindow() {
  win = new BrowserWindow({
    icon: path.join(process.env.VITE_PUBLIC!, "electron-vite.svg"),
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // ✅ 初始化 launcher（能把 status/log/message 推给 renderer）
  unityLauncher = new UnityLauncher({
    onStatus: (s) => win?.webContents.send("unity:status", s),
    onMessage: (m) => win?.webContents.send("unity:message", m),
    onLog: (line) => win?.webContents.send("unity:log", line),
  });

  // ✅ IPC：renderer -> main
  ipcMain.handle("unity:start", async () => {
    const exe = getUnityExePath();
    unityLauncher?.start(exe);
    return { ok: true };
  });

  ipcMain.handle("unity:stop", async () => {
    await unityLauncher?.stop();
    return { ok: true };
  });

  ipcMain.handle("unity:send", async (_evt, cmd: ElectronToUnity) => {
    unityLauncher?.send(cmd);
    return { ok: true };
  });

  // Test message
  win.webContents.on("did-finish-load", () => {
    win?.webContents.send("main-process-message", new Date().toLocaleString());
  });

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(RENDERER_DIST, "index.html"));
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

// ✅ 关键：退出时确保 Unity 不残留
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
