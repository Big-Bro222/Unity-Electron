import { app, BrowserWindow } from "electron";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "child_process";
import fs from "node:fs";

import { UnityLauncher } from "../src/main/unityLauncher" // ✅ 正确：同目录 main 下
import type { ElectronToUnity } from "../../../shared/protocol/m0"; // ✅ 关键修正：退4级

console.log("Node works:", typeof spawn === "function");

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.env.APP_ROOT = path.join(__dirname, "..");

export const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
export const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
export const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, "public")
  : RENDERER_DIST;

let win: BrowserWindow | null = null;
let unityLauncher: UnityLauncher | null = null;

function getUnityExePath(): string {
  // 运行 npm run dev 时 cwd 通常是 Unity-Electron/app/Electron
  const repoRoot = path.resolve(process.cwd(), "..", "..");

  // 你当前写的是 build/Unity（请确保你真的把 Unity build 放在这里）
  const base = path.join(repoRoot, "build", "Unity");
  console.log(base);

  if (process.platform === "win32") {
    return path.join(base, "Windows", "Unity-Electron.exe");
  }
  return path.join(base, "Linux", "Unity-Electron.x86_64");
}

function autoStartUnity() {
  if (!unityLauncher) return;

  const exe = getUnityExePath();
  const exists = fs.existsSync(exe);

  // 既打到终端，也发到 renderer（如果你还没写 renderer 监听，也没关系）
  console.log(`[main] autoStartUnity exe=${exe} exists=${exists}`);
  win?.webContents.send("unity:log", `[main] autoStartUnity exe=${exe} exists=${exists}`);

  if (!exists) {
    win?.webContents.send("unity:status", { status: "error", reason: "Unity exe not found" });
    return;
  }

  try {
    unityLauncher.start(exe);

    // 可选：启动后发一个 ping，验证 stdin/stdout 通道（如果你 Unity 端实现了 ping）
    setTimeout(() => {
      const cmd: ElectronToUnity = { type: "ping", id: `ping-${Date.now()}` };
      try {
        unityLauncher?.send(cmd);
      } catch (e) {
        win?.webContents.send("unity:log", `[main] auto ping failed: ${String(e)}`);
      }
    }, 800);
  } catch (e) {
    win?.webContents.send("unity:log", `[main] unityLauncher.start throw: ${String(e)}`);
    win?.webContents.send("unity:status", { status: "error", reason: "start throw" });
  }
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

  unityLauncher = new UnityLauncher({
    onStatus: (s) => win?.webContents.send("unity:status", s),
    onMessage: (m) => win?.webContents.send("unity:message", m),
    onLog: (line) => win?.webContents.send("unity:log", line),
  });

  win.webContents.on("did-finish-load", () => {
    win?.webContents.send("main-process-message", new Date().toLocaleString());

    // ✅ 关键：窗口 ready 后自动启动 Unity
    autoStartUnity();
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

// ✅ 退出时确保 Unity 不残留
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