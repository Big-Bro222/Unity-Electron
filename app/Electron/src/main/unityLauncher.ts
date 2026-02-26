import { spawn, execFile, type ChildProcessWithoutNullStreams } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ElectronToUnity, UnityToElectron } from "../../../../shared/protocol/m0";

type Status =
  | { status: "starting" }
  | { status: "ready" }
  | { status: "stopped" }
  | { status: "error"; reason: string };

interface Handlers {
  onStatus?: (s: Status) => void;
  onMessage?: (m: UnityToElectron) => void;
  onLog?: (line: string) => void;
}

/** Newline framed buffer for stdout/stderr chunks */
class LineBuffer {
  private buf = "";
  push(chunk: Buffer | string) {
    this.buf += chunk.toString();
    const out: string[] = [];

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

function safeJsonParse(line: string): any | null {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function isReadyEvent(m: any): boolean {
  if (!m || typeof m !== "object") return false;
  if (m.type !== "event") return false;
  // 兼容 Ready/ready，避免大小写坑
  return String(m.name).toLowerCase() === "ready";
}

export class UnityLauncher {
  private child: ChildProcessWithoutNullStreams | null = null;
  private status: Status = { status: "stopped" };
  private outBuf = new LineBuffer();
  private errBuf = new LineBuffer();

  private logOut: fs.WriteStream | null = null;
  private logErr: fs.WriteStream | null = null;

  constructor(private handlers: Handlers = {}) {}

  private setStatus(next: Status) {
    this.status = next;
    this.handlers.onStatus?.(next);
  }

  start(unityExePath: string) {
    if (this.child) return;

    // logs folder (optional)
    const repoRoot = path.resolve(process.cwd(), "..", ".."); // app/Electron -> repo root
    const logDir = path.join(repoRoot, "logs", "unity");
    fs.mkdirSync(logDir, { recursive: true });

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    this.logOut = fs.createWriteStream(path.join(logDir, `unity_${stamp}.out.log`), { flags: "a" });
    this.logErr = fs.createWriteStream(path.join(logDir, `unity_${stamp}.err.log`), { flags: "a" });

    this.setStatus({ status: "starting" });

    // ✅ 推荐：把 Unity 的 log 重定向到 stdout，这样 Debug.Log 也能被你看到
    const args = ["-logFile", "-"];

    this.child = spawn(unityExePath, args, {
      cwd: path.dirname(unityExePath),
      stdio: ["pipe", "pipe", "pipe"], // ✅ stdin 必须 pipe
      windowsHide: false,
    });

    this.handlers.onLog?.(`[launcher] started pid=${this.child.pid} exe=${unityExePath}`);

    // ✅ stdin error (写不进去/管道断开会在这里暴露)
    this.child.stdin.on("error", (e) => {
      this.handlers.onLog?.(`[launcher] stdin error: ${String(e)}`);
    });

    // stdout
    this.child.stdout.on("data", (chunk) => {
      this.logOut?.write(chunk);
      for (const line of this.outBuf.push(chunk)) {
        this.handlers.onLog?.(`[unity:stdout] ${line}`);

        const msg = safeJsonParse(line);
        if (msg) {
          if (isReadyEvent(msg)) this.setStatus({ status: "ready" });
          this.handlers.onMessage?.(msg as UnityToElectron);
        }
      }
    });

    // stderr
    this.child.stderr.on("data", (chunk) => {
      this.logErr?.write(chunk);
      for (const line of this.errBuf.push(chunk)) {
        this.handlers.onLog?.(`[unity:stderr] ${line}`);
      }
    });

    this.child.on("exit", (code, signal) => {
      this.handlers.onLog?.(`[launcher] exit code=${code} signal=${signal}`);
      this.setStatus({ status: "stopped" });
      this.cleanup();
    });

    this.child.on("error", (err) => {
      this.handlers.onLog?.(`[launcher] error ${String(err)}`);
      this.setStatus({ status: "error", reason: String(err) });
      this.cleanup();
    });
  }

  /** ✅ critical: always newline-terminate, because Unity uses ReadLine() */
  send(cmd: ElectronToUnity) {
    if (!this.child) throw new Error("Unity not running");

    const json = JSON.stringify(cmd);
    const line = json + "\n"; // ✅ 必须有 \n
    this.child.stdin.write(line, "utf8");

    this.handlers.onLog?.(`[launcher] -> unity ${json}`);
  }

  async stop(timeoutMs = 2000) {
    if (!this.child) return;

    const child = this.child;
    const pid = child.pid;

    // 1) graceful quit - must match Unity side: {type:"command", name:"Quit"}
    try {
      this.send({
        type: "command",
        name: "Quit",
        id: `quit-${Date.now()}`,
      } as unknown as ElectronToUnity);
    } catch {
      // ignore
    }

    // 2) wait for exit
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeoutMs);
      child.once("exit", () => {
        clearTimeout(t);
        resolve();
      });
    });

    // 3) if still alive, force kill
    if (!this.child) return;

    this.handlers.onLog?.("[launcher] kill fallback");

    if (!pid) {
      try {
        this.child.kill();
      } catch {}
      return;
    }

    if (process.platform === "win32") {
      await new Promise<void>((resolve) => {
        execFile("taskkill", ["/PID", String(pid), "/T", "/F"], (err, stdout, stderr) => {
          if (stdout) this.handlers.onLog?.(`[taskkill] ${stdout.trim()}`);
          if (stderr) this.handlers.onLog?.(`[taskkill:err] ${stderr.trim()}`);
          if (err) this.handlers.onLog?.(`[taskkill:error] ${String(err)}`);
          resolve();
        });
      });
    } else {
      try {
        child.kill("SIGKILL");
      } catch (e) {
        this.handlers.onLog?.(`[launcher] SIGKILL failed: ${String(e)}`);
        try {
          child.kill();
        } catch {}
      }
    }
  }

  private cleanup() {
    this.child = null;
    this.logOut?.end();
    this.logErr?.end();
    this.logOut = null;
    this.logErr = null;
  }
}