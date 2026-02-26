import { app, BrowserWindow } from "electron";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { ipcMain } from "electron";

import { UnityLauncher } from "../src/main/unityLauncher";
import type { ElectronToUnity } from "../../../shared/protocol/m0";

console.log("Node works");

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

ipcMain.handle("unity:setRotateSpeed", async (_e, speed: number) => {
  if (!unityLauncher) return { ok: false };

  unityLauncher.send({
    type: "command",
    name: "SetRotateSpeed",
    id: crypto.randomUUID(),
    payload: { speed },
  });

  return { ok: true };
});

function getUnityExePath(): string {
  const repoRoot = path.resolve(process.cwd(), "..", "..");
  const base = path.join(repoRoot, "build", "Unity");

  if (process.platform === "win32") {
    return path.join(base, "Windows", "Unity-Electron.exe");
  }
  return path.join(base, "Linux", "Unity-Electron.x86_64");
}

function autoStartUnity() {
  if (!unityLauncher) return;

  const exe = getUnityExePath();
  const exists = fs.existsSync(exe);

  console.log(`[main] Unity path: ${exe} exists=${exists}`);

  if (!exists) {
    console.error("Unity exe not found");
    return;
  }

  unityLauncher.start(exe);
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
    onStatus: (s) => {
      console.log("STATUS:", s);
      win?.webContents.send("unity:status", s);
    },

    onLog: (line) => {
      console.log(line);
      win?.webContents.send("unity:log", line);
    },

    onMessage: (m) => {
      console.log("MESSAGE:", m);
      win?.webContents.send("unity:message", m);

      // ✅ 收到 Ready 之后再发 Ping
      if (m.type === "event" && m.name === "Ready") {
        const cmd: ElectronToUnity = {
          type: "command",
          name: "Ping",
          id: crypto.randomUUID(),
        };

        unityLauncher?.send(cmd);
      }

        // ✅ 收到 Ping 的 response 以后，发 SetRotateSpeed
      if (m.type === "response" && m.ok === true) {
        unityLauncher?.send({
          type: "command",
          name: "SetRotateSpeed",
          id: crypto.randomUUID(),
          payload: { speed: 2.5 },
        });
      }
    },
  });

  win.webContents.on("did-finish-load", () => {
    win?.webContents.send("main-process-message", new Date().toLocaleString());

    // 自动启动 Unity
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