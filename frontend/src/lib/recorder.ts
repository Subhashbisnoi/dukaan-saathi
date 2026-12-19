import type { SessionSocket } from "../api/ws";

const PREFERRED = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

/** Push-to-talk recorder that streams chunks over the session socket. */
export class PttRecorder {
  private rec: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private starting: Promise<void> | null = null;
  private stopRequested = false;

  constructor(private sock: SessionSocket) {}

  get active() {
    return !!this.rec || !!this.starting;
  }

  async start(): Promise<void> {
    if (this.active) return;
    this.stopRequested = false;
    this.starting = (async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("Is browser mein mic recording nahi chalti (MediaRecorder unavailable)");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = PREFERRED.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      this.stream = stream;
      this.rec = rec;
      this.sock.sendJson({ t: "audio.start", mime: (rec.mimeType || mime || "audio/webm").split(";")[0] });
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.sock.sendBlob(e.data);
      };
      rec.onstop = () => {
        this.sock.sendJson({ t: "audio.end" });
        this.stream?.getTracks().forEach((t) => t.stop());
        this.stream = null;
        this.rec = null;
      };
      rec.start(250);
    })();
    try {
      await this.starting;
    } finally {
      this.starting = null;
    }
    if (this.stopRequested) this.stop();
  }

  stop() {
    if (this.starting) {
      this.stopRequested = true;
      return;
    }
    if (this.rec && this.rec.state !== "inactive") {
      try {
        this.rec.stop();
      } catch {
        /* ignore */
      }
    }
  }
}
