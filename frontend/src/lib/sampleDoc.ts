// Demo-only sample images for the camera sheet, drawn on a canvas so no real document is ever bundled.
// They are schematic ("DEMO SAMPLE"), not replicas of any government card. The server never reads the
// pixels: its OCR is simulated, and the image is discarded after hashing.
import type { DocKind } from "../api/types";

const W = 640;
const H = 400;

function card(ctx: CanvasRenderingContext2D, title: string, accent: string, lines: string[]) {
  ctx.fillStyle = "#eef1f5";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#c9d1dc";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(40, 40, W - 80, H - 80, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fillRect(40, 40, W - 80, 54);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText(title, 64, 76);
  ctx.fillStyle = "#d7dde6";
  ctx.fillRect(66, 124, 120, 150);
  ctx.fillStyle = "#9aa6b5";
  ctx.beginPath();
  ctx.arc(126, 180, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(86, 222, 80, 46);
  ctx.fillStyle = "#33404f";
  ctx.font = "20px system-ui, sans-serif";
  lines.forEach((l, i) => ctx.fillText(l, 214, 146 + i * 34));
  ctx.save();
  ctx.translate(W / 2, H / 2 + 20);
  ctx.rotate(-0.18);
  ctx.fillStyle = "rgba(235, 87, 87, 0.28)";
  ctx.font = "bold 56px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DEMO SAMPLE", 0, 0);
  ctx.restore();
}

function shop(ctx: CanvasRenderingContext2D, name: string) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#bfe6fb");
  g.addColorStop(1, "#f7f2e8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#e3a64b";
  ctx.fillRect(90, 90, W - 180, 60);
  ctx.fillStyle = "#3b2a12";
  ctx.font = "bold 30px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(name, W / 2, 132);
  ctx.fillStyle = "#8a6b4a";
  ctx.fillRect(90, 150, W - 180, 190);
  ctx.fillStyle = "#f1e3c8";
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) ctx.fillRect(108 + c * 72, 166 + r * 58, 58, 44);
  ctx.fillStyle = "#00baf2";
  ctx.fillRect(W - 150, 280, 46, 56);
  ctx.textAlign = "start";
}

function face(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#dfe7ef";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#b98b6a";
  ctx.beginPath();
  ctx.ellipse(W / 2, 170, 78, 96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a2a20";
  ctx.beginPath();
  ctx.ellipse(W / 2, 102, 84, 44, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#2b2b2b";
  ctx.fillRect(W / 2 - 40, 160, 20, 7);
  ctx.fillRect(W / 2 + 20, 160, 20, 7);
  ctx.fillStyle = "#6a8caf";
  ctx.fillRect(W / 2 - 140, 270, 280, 130);
}

export function drawSample(canvas: HTMLCanvasElement, kind: DocKind, shopName: string) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (kind === "AADHAAR") card(ctx, "Identity card · sample", "#5a7fa8", ["Name: ████████", "Year of birth: ████", "XXXX XXXX ████", "Address: ████████"]);
  else if (kind === "PAN") card(ctx, "Tax ID card · sample", "#4f6d8f", ["Name: ████████", "Year of birth: ████", "ID: ██████████", ""]);
  else if (kind === "SHOP") shop(ctx, shopName);
  else face(ctx);
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.85));
}
