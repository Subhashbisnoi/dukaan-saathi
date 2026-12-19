import { WS_BASE } from "./config";
import type { ServerMsg } from "./types";

type Handlers = {
  onMessage: (m: ServerMsg) => void;
  onStatus: (s: "connecting" | "open" | "closed") => void;
};

/**
 * One WebSocket per merchant session, with exponential-backoff reconnect.
 * Outgoing frames are serialised through a promise chain so that async
 * binary chunks (Blob.arrayBuffer) never overtake a later `audio.end`.
 */
export class SessionSocket {
  private ws: WebSocket | null = null;
  private merchantId: string | null = null;
  private attempt = 0;
  private timer: number | null = null;
  private closedByUs = false;
  private chain: Promise<void> = Promise.resolve();

  constructor(private h: Handlers) {}

  connect(merchantId: string) {
    this.disconnect();
    this.merchantId = merchantId;
    this.closedByUs = false;
    this.attempt = 0;
    this.open();
  }

  disconnect() {
    this.closedByUs = true;
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
    this.ws = null;
  }

  get isOpen() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  private open() {
    if (!this.merchantId) return;
    this.h.onStatus("connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${WS_BASE}/ws/session/${encodeURIComponent(this.merchantId)}`);
    } catch {
      this.scheduleReconnect();
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.attempt = 0;
      this.h.onStatus("open");
      this.sendJson({ t: "hello", client: "device" });
    };
    ws.onmessage = (ev) => {
      if (ws !== this.ws || typeof ev.data !== "string") return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(ev.data) as ServerMsg;
      } catch {
        return;
      }
      if (msg && typeof msg === "object" && "t" in msg) this.h.onMessage(msg);
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.h.onStatus("closed");
      if (!this.closedByUs) this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  private scheduleReconnect() {
    const delay = Math.min(10000, 500 * 2 ** this.attempt) + Math.random() * 300;
    this.attempt++;
    this.timer = window.setTimeout(() => this.open(), delay);
  }

  private enqueue(fn: () => Promise<void> | void) {
    this.chain = this.chain.then(fn).catch(() => undefined);
  }

  sendJson(obj: unknown): boolean {
    if (!this.isOpen) return false;
    this.enqueue(() => {
      if (this.isOpen) this.ws!.send(JSON.stringify(obj));
    });
    return true;
  }

  sendBlob(b: Blob) {
    this.enqueue(async () => {
      const buf = await b.arrayBuffer();
      if (this.isOpen && buf.byteLength) this.ws!.send(buf);
    });
  }
}
