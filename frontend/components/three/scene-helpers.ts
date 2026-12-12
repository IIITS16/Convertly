import * as THREE from "three";

export type CubeFileKind = "pdf" | "jpg" | "png" | "webp" | "core";

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedWebGLSupport: boolean | null = null;

export function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    cachedWebGLSupport = Boolean(gl);
    if (gl && "getExtension" in gl) {
      const loseCtx = gl.getExtension("WEBGL_lose_context");
      loseCtx?.loseContext();
    }
  } catch {
    cachedWebGLSupport = false;
  }
  return cachedWebGLSupport;
}

export function createFormatGlyphTexture(
  label: "PDF" | "JPG" | "PNG" | "WEBP",
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    // Subtle dark backing plate
    ctx.fillStyle = "rgba(5, 8, 18, 0.85)";
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(24, 24, 208, 208, 18);
    ctx.fill();
    ctx.stroke();

    // Inner corner bracket frame
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 40, 176, 176);

    // Subtle graphic icon hint above typography
    ctx.fillStyle = accentHex;
    if (label === "PDF") {
      // Layered document lines
      ctx.fillRect(62, 62, 88, 7);
      ctx.fillStyle = "rgba(248, 250, 252, 0.55)";
      ctx.fillRect(62, 80, 132, 4);
      ctx.fillRect(62, 92, 110, 4);
    } else if (label === "PNG") {
      // Alpha checkerboard diamond hint
      for (let r = 0; r < 2; r += 1) {
        for (let c = 0; c < 4; c += 1) {
          ctx.fillStyle = (r + c) % 2 === 0 ? accentHex : "rgba(255, 255, 255, 0.22)";
          ctx.fillRect(62 + c * 16, 62 + r * 16, 14, 14);
        }
      }
    } else if (label === "JPG") {
      // Aperture mountain glyph
      ctx.beginPath();
      ctx.moveTo(64, 98);
      ctx.lineTo(94, 66);
      ctx.lineTo(120, 88);
      ctx.lineTo(142, 72);
      ctx.lineTo(170, 98);
      ctx.closePath();
      ctx.fill();
    } else {
      // Concentric optimization ring
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(84, 80, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillRect(114, 72, 68, 5);
      ctx.fillStyle = "rgba(248, 250, 252, 0.5)";
      ctx.fillRect(114, 84, 48, 4);
    }

    // Main format code
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 46px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 128, 158);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createRadialHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 12, 256, 256, 250);
    grad.addColorStop(0, "rgba(56, 189, 248, 0.42)");
    grad.addColorStop(0.28, "rgba(59, 130, 246, 0.24)");
    grad.addColorStop(0.58, "rgba(139, 92, 246, 0.12)");
    grad.addColorStop(1, "rgba(2, 3, 8, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
