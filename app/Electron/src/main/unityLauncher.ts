import { spawn, ChildProcessWithoutNullStreams } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { ElectronToUnity, UnityToElectron, jsonl } from "../../../../shared/protocol/m0";

type Status = "stopped" | "starting" | "ready" | "error";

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
      if (line.trim()) out.push(line);
    }
    return out;
  }
}

export class UnityLauncher {
  private child: ChildProcessWithoutNullStreams | null = null;
  private status: Status = "stopped";
  private outBuf = new LineBuffer();
  private errBuf = new LineBuffer();

  private logOut: fs.WriteStream | null = null;
  private logErr: fs.WriteStream | null = null;

  constructor(
    private handlers: {
      onStatus?: (s: { status: Status; reason?: string }) => void;
      onMessage?: (m: UnityToElectron) => void;
      onLog?: (line: string) => void;
    } = {}
  ) {}

  private setStatus(status: Status, reason?: string) {
    this.status = status;
    this.handlers.onStatus?.({ status, reason });
  }

  start(unityExePath: string) {
    if (this.child) return;

    const repoRoot = path.resolve(process.cwd(), "..", ".."); // app/Electron -> repo root
    const logDir = path.join(repoRoot, "logs", "unity");
    fs.mkdirSync(logDir, { recursive: true });

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    this.logOut = fs.createWriteStream(path.join(logDir, `unity_${stamp}.out.log`), { flags: "a" });
    this.logErr = fs.createWriteStream(path.join(logDir, `unity_${stamp}.err.log`), { flags: "a" });

    this.setStatus("starting");

    this.child = spawn(unityExePath, [], {
      cwd: path.dirname(unityExePath),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: false,
    });

    this.handlers.onLog?.(`[launcher] started pid=${this.child.pid} exe=${unityExePath}`);

    this.child.stdout.on("data", (chunk) => {
      this.logOut?.write(chunk);
      for (const line of this.outBuf.push(chunk)) {
        this.handlers.onLog?.(`[unity:stdout] ${line}`);
        const msg = this.tryParse(line);
        if (msg) {
          if (msg.type === "event" && msg.name === "ready") this.setStatus("ready");
          this.handlers.onMessage?.(msg);
        }
      }
    });

    this.child.stderr.on("data", (chunk) => {
      this.logErr?.write(chunk);
      for (const line of this.errBuf.push(chunk)) {
        this.handlers.onLog?.(`[unity:stderr] ${line}`);
      }
    });

    this.child.on("exit", (code, signal) => {
      this.handlers.onLog?.(`[launcher] exit code=${code} signal=${signal}`);
      this.setStatus("stopped");
      this.cleanup();
    });

    this.child.on("error", (err) => {
      this.handlers.onLog?.(`[launcher] error ${String(err)}`);
      this.setStatus("error", "spawn error");
      this.cleanup();
    });
  }

  send(cmd: ElectronToUnity) {
    if (!this.child) throw new Error("Unity not running");
    this.child.stdin.write(jsonl(cmd), "utf8");
    this.handlers.onLog?.(`[launcher] -> unity ${JSON.stringify(cmd)}`);
  }

  async stop(timeoutMs = 2000) {
    if (!this.child) return;

    try {
      this.send({ type: "quit", id: `quit-${Date.now()}` });
    } catch {}

    const child = this.child;

    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeoutMs);
      child.once("exit", () => {
        clearTimeout(t);
        resolve();
      });
    });

    if (this.child) {
      this.handlers.onLog?.("[launcher] kill fallback");
      try {
        this.child.kill("SIGKILL");
      } catch {}
    }
  }

  private tryParse(line: string): UnityToElectron | null {
    try {
      return JSON.parse(line) as UnityToElectron;
    } catch {
      return null;
    }
  }

  private cleanup() {
    this.child = null;
    this.logOut?.end(); this.logErr?.end();
    this.logOut = null; this.logErr = null;
  }
}