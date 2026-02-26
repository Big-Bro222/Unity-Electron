export type ElectronToUnity =
  | {
      type: "command"
      name: "Ping"
      id: string
    }
  | {
      type: "command"
      name: "SetRotateSpeed"
      id: string
      payload: { speed: number }
    }
  | {
      type: "command"
      name: "Quit"
      id: string
    }

export type UnityToElectron =
  | {
      type: "event"
      name: "Ready"
      version: "m0"
    }
  | {
      type: "response"
      id: string
      ok: true
      payload?: any
    }
  | {
      type: "error"
      id?: string
      message: string
    }

export const jsonl = (obj: unknown) =>
  JSON.stringify(obj) + "\n"