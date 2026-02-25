// Unity-Electron/shared/protocol/m0.ts
export type UnityToElectron =
  | { type: "event"; name: "ready"; version: "m0"; pid?: number }
  | { type: "pong"; id: string }
  | { type: "ack"; id: string; ok: true }
  | { type: "bye"; id: string }
  | { type: "error"; message: string; id?: string };

export type ElectronToUnity =
  | { type: "ping"; id: string }
  | { type: "setState"; id: string; payload: { rotateSpeed?: number; label?: string } }
  | { type: "quit"; id: string };

export const jsonl = (obj: unknown) => JSON.stringify(obj) + "\n";