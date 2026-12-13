export type ScanlineMotionInput = {
  lineY: number;
  sculptureHeight: number;
  wavePhase: number;
  pointerY: number | null;
  pointerX: number | null;
  shockwaveProgress: number | null;
  shockwaveOriginY?: number;
  maxShift?: number;
};

export type ScanlineMotionOutput = {
  dx: number;
  extraWidth: number;
  opacityBoost: number;
};

const SCRAMBLE_GLYPHS = ["#", "=", "/", ">", "_", "0", "1", "[", "]", ":"];

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Pure, deterministic displacement & scanbeam boost math for the monochrome
 * scanline sculpture. Combines:
 * 1) A slow continuous CRT scanbeam sweep + breathing wave,
 * 2) Pointer-proximity magnetic deflection when hovered, and
 * 3) A bounded radial shockwave ring on click.
 */
export function computeScanlineDisplacement(
  input: ScanlineMotionInput,
): ScanlineMotionOutput {
  const height = Math.max(1, Number.isFinite(input.sculptureHeight) ? input.sculptureHeight : 520);
  const maxShift = Math.max(2, Number.isFinite(input.maxShift ?? 18) ? (input.maxShift ?? 18) : 18);
  const normY = clamp(input.lineY / height, 0, 1);
  const phase = Number.isFinite(input.wavePhase) ? input.wavePhase : 0;

  // 1. Ambient CRT sweep wave & subtle breathing
  const beamCenter = ((phase * 0.22) % 1.3) - 0.15;
  const distToBeam = Math.abs(normY - beamCenter);
  const beamFactor = Math.exp(-(distToBeam * distToBeam) / 0.0085);
  const ambientWave = Math.sin(normY * Math.PI * 5 - phase * 1.45) * 2.1;

  let dx = ambientWave + beamFactor * 3.8;
  let extraWidth = beamFactor * 6.5;
  let opacityBoost = beamFactor * 0.26;

  // 2. Magnetic pointer deflection (smooth Gaussian band around pointerY)
  if (
    input.pointerY !== null &&
    input.pointerX !== null &&
    Number.isFinite(input.pointerY) &&
    Number.isFinite(input.pointerX)
  ) {
    const pNormY = clamp(input.pointerY / height, 0, 1);
    const pNormX = clamp(input.pointerX, 0, 1);
    const dy = normY - pNormY;
    const proximity = Math.exp(-(dy * dy) / 0.016);
    const direction = pNormX < 0.5 ? -1 : 1;
    dx += direction * proximity * (maxShift * 0.65);
    extraWidth += proximity * (maxShift * 0.45);
    opacityBoost += proximity * 0.22;
  }

  // 3. Click radial shockwave pulse
  if (
    input.shockwaveProgress !== null &&
    Number.isFinite(input.shockwaveProgress) &&
    input.shockwaveProgress >= 0 &&
    input.shockwaveProgress <= 1
  ) {
    const p = input.shockwaveProgress;
    const originNormY = clamp((input.shockwaveOriginY ?? height * 0.5) / height, 0, 1);
    const ringRadius = p * 1.15;
    const distFromOrigin = Math.abs(normY - originNormY);
    const ringDelta = Math.abs(distFromOrigin - ringRadius);
    const ringEnvelope = Math.exp(-(ringDelta * ringDelta) / 0.009) * (1 - p);
    const sign = normY >= originNormY ? 1 : -1;

    dx += sign * ringEnvelope * (maxShift * 0.85);
    extraWidth += ringEnvelope * (maxShift * 0.75);
    opacityBoost += ringEnvelope * 0.35;
  }

  return {
    dx: Number(clamp(dx, -maxShift, maxShift).toFixed(3)),
    extraWidth: Number(clamp(extraWidth, 0, maxShift * 1.1).toFixed(3)),
    opacityBoost: Number(clamp(opacityBoost, 0, 0.55).toFixed(3)),
  };
}

/**
 * Deterministic pixel/terminal decode frame for Silkscreen display headings.
 * - Preserves spaces and exact string length so layout never shifts.
 * - Returns exact `target` when `progress >= 1`.
 */
export function scrambleTextFrame(
  target: string,
  progress: number,
  seed = 0,
): string {
  if (!target) return "";
  const p = clamp(progress, 0, 1);
  if (p >= 1) return target;

  const chars = Array.from(target);
  const revealedCount = Math.floor(p * chars.length);
  const safeSeed = Math.abs(Math.floor(Number.isFinite(seed) ? seed : 0));

  return chars
    .map((ch, idx) => {
      if (ch === " " || ch === "\n") return ch;
      if (idx < revealedCount) return ch;
      const hash = (idx * 31 + safeSeed * 17 + Math.floor(p * 29)) % SCRAMBLE_GLYPHS.length;
      return SCRAMBLE_GLYPHS[hash];
    })
    .join("");
}
