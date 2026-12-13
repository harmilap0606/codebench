export type SculptureShapeId = "monolith" | "cube" | "torus" | "helix";

export type Vec3 = {
  x: number;
  y: number;
  z: number;
};

export type ProjectedSlice = {
  y: number;
  x: number;
  width: number;
  thickness: number;
  opacity: number;
  depth: number;
};

export type SculptureShapeMeta = {
  id: SculptureShapeId;
  code: string;
  label: string;
};

export const SCULPTURE_SHAPES: SculptureShapeMeta[] = [
  { id: "monolith", code: "01", label: "MONOLITH" },
  { id: "cube", code: "02", label: "SANDBOX" },
  { id: "torus", code: "03", label: "KERNEL" },
  { id: "helix", code: "04", label: "PIPELINE" },
];

export function nextSculptureShape(current: SculptureShapeId): SculptureShapeId {
  const idx = SCULPTURE_SHAPES.findIndex((s) => s.id === current);
  return SCULPTURE_SHAPES[(idx + 1) % SCULPTURE_SHAPES.length].id;
}

export function rotatePoint3D(p: Vec3, rotX: number, rotY: number, rotZ = 0): Vec3 {
  // Rotate around Y
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const x1 = p.x * cosY - p.z * sinY;
  const z1 = p.x * sinY + p.z * cosY;

  // Rotate around X
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const y2 = p.y * cosX - z1 * sinX;
  const z2 = p.y * sinX + z1 * cosX;

  // Rotate around Z
  if (rotZ === 0) {
    return { x: x1, y: y2, z: z2 };
  }
  const cosZ = Math.cos(rotZ);
  const sinZ = Math.sin(rotZ);
  return {
    x: x1 * cosZ - y2 * sinZ,
    y: x1 * sinZ + y2 * cosZ,
    z: z2,
  };
}

/**
 * Deterministically generates a canonical point-cloud / surface lattice of N=320 points
 * in [-1, 1]^3 for each of the 4 shapes so we can smoothly interpolate (morph!)
 * point-for-point between any two 3D sculptures with zero allocations per frame.
 */
export const SCULPTURE_POINT_COUNT = 320;

export function generateShapeCloud(shape: SculptureShapeId): Vec3[] {
  const pts: Vec3[] = [];
  const count = SCULPTURE_POINT_COUNT;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const u = (i % 20) / 19;
    const v = Math.floor(i / 20) / 15;

    if (shape === "monolith") {
      // Sculpted architectural prism + carved core cavity + top crest
      const theta = u * Math.PI * 2;
      const y = (v - 0.5) * 1.75;
      const profile = Math.sqrt(Math.max(0.05, 1 - Math.pow(y / 1.05, 2)));
      const notch = y < -0.5 && Math.cos(theta) < 0 ? 0.42 : 0;
      const r = (0.72 * profile + notch * 0.22) * (1 + 0.08 * Math.cos(theta * 4));
      pts.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r * 0.78,
      });
    } else if (shape === "cube") {
      // Isometric Docker/sandbox wireframe + face lattice cube
      const face = i % 6;
      const local = Math.floor(i / 6);
      const grid = 7;
      const gx = ((local % grid) / (grid - 1)) * 2 - 1;
      const gy = ((Math.floor(local / grid) % grid) / (grid - 1)) * 2 - 1;
      const s = 0.74;
      if (face === 0) pts.push({ x: gx * s, y: gy * s, z: s });
      else if (face === 1) pts.push({ x: gx * s, y: gy * s, z: -s });
      else if (face === 2) pts.push({ x: s, y: gx * s, z: gy * s });
      else if (face === 3) pts.push({ x: -s, y: gx * s, z: gy * s });
      else if (face === 4) pts.push({ x: gx * s, y: s, z: gy * s });
      else pts.push({ x: gx * s, y: -s, z: gy * s });
    } else if (shape === "torus") {
      // Kernel ring torus
      const major = 0.68;
      const minor = 0.3;
      const a = u * Math.PI * 2;
      const b = v * Math.PI * 2;
      const r = major + minor * Math.cos(b);
      pts.push({
        x: r * Math.cos(a),
        y: minor * Math.sin(b) * 1.45,
        z: r * Math.sin(a),
      });
    } else {
      // Double-helix execution pipeline with cross-rungs
      const strand = i % 2;
      const turns = 2.6;
      const angle = t * Math.PI * 2 * turns + strand * Math.PI;
      const isRung = i % 8 === 0;
      const radius = isRung ? 0.32 * Math.cos(t * 19) : 0.66;
      pts.push({
        x: Math.cos(angle) * radius,
        y: (t - 0.5) * 1.8,
        z: Math.sin(angle) * radius,
      });
    }
  }

  return pts;
}

/**
 * Projects a morphed 3D point cloud into quantized horizontal monochrome scanline slices
 * so the 3D object renders with the exact high-contrast scanline aesthetic of CodeBench.
 */
export function projectCloudToScanlines(params: {
  fromCloud: Vec3[];
  toCloud: Vec3[];
  morphT: number;
  rotX: number;
  rotY: number;
  width: number;
  height: number;
  rowStep?: number;
  burstProgress?: number;
  pointerNormX?: number | null;
  pointerNormY?: number | null;
}): ProjectedSlice[] {
  const {
    fromCloud,
    toCloud,
    morphT,
    rotX,
    rotY,
    width,
    height,
    rowStep = 6,
    burstProgress = 0,
    pointerNormX = null,
    pointerNormY = null,
  } = params;

  const safeW = Math.max(120, width);
  const safeH = Math.max(120, height);
  const step = Math.max(4, rowStep);
  const t = Math.max(0, Math.min(1, Number.isFinite(morphT) ? morphT : 1));
  const easedMorph = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const burst = Math.max(0, Math.min(1, Number.isFinite(burstProgress) ? burstProgress : 0));
  const burstAmp = Math.sin(burst * Math.PI) * 0.65;

  const rows = Math.ceil(safeH / step);
  const rowMinX = new Float32Array(rows).fill(Infinity);
  const rowMaxX = new Float32Array(rows).fill(-Infinity);
  const rowMaxZ = new Float32Array(rows).fill(-Infinity);
  const rowCounts = new Uint16Array(rows);

  const cx = safeW * 0.54;
  const cy = safeH * 0.5;
  const scale = Math.min(safeW, safeH) * 0.42;
  const camDist = 3.2;

  const count = Math.min(fromCloud.length, toCloud.length);
  for (let i = 0; i < count; i++) {
    const a = fromCloud[i];
    const b = toCloud[i];

    // Smooth morph + ferrofluid radial scatter on click burst
    let lx = a.x + (b.x - a.x) * easedMorph;
    let ly = a.y + (b.y - a.y) * easedMorph;
    let lz = a.z + (b.z - a.z) * easedMorph;

    if (burstAmp > 0.001) {
      const seed = Math.sin(i * 12.9898) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const radial = 1 + burstAmp * (0.45 + frac * 0.9);
      lx *= radial;
      ly *= radial;
      lz *= radial;
    }

    const r = rotatePoint3D({ x: lx, y: ly, z: lz }, rotX, rotY);
    const persp = camDist / Math.max(0.9, camDist - r.z);
    const sx = cx + r.x * scale * persp;
    const sy = cy + r.y * scale * persp;

    const rowIdx = Math.floor(sy / step);
    if (rowIdx >= 1 && rowIdx < rows - 1) {
      if (sx < rowMinX[rowIdx]) rowMinX[rowIdx] = sx;
      if (sx > rowMaxX[rowIdx]) rowMaxX[rowIdx] = sx;
      if (r.z > rowMaxZ[rowIdx]) rowMaxZ[rowIdx] = r.z;
      rowCounts[rowIdx]++;
    }
  }

  const slices: ProjectedSlice[] = [];
  for (let r = 1; r < rows - 1; r++) {
    if (rowCounts[r] === 0) continue;
    const y = r * step;
    let xStart = rowMinX[r];
    let xEnd = rowMaxX[r];

    // Pointer proximity magnetic stretch
    if (pointerNormX !== null && pointerNormY !== null) {
      const dy = y / safeH - pointerNormY;
      const pull = Math.exp(-(dy * dy) / 0.018);
      const dir = pointerNormX < 0.5 ? -1 : 1;
      xStart += dir * pull * 14;
      xEnd += dir * pull * 14 + pull * 10;
    }

    const clampedStart = Math.max(8, Math.min(safeW - 14, xStart));
    const clampedEnd = Math.max(clampedStart + 10, Math.min(safeW - 6, xEnd));
    const span = clampedEnd - clampedStart;
    const depthNorm = Math.max(0, Math.min(1, (rowMaxZ[r] + 1.2) / 2.4));

    slices.push({
      y,
      x: Number(clampedStart.toFixed(2)),
      width: Number(span.toFixed(2)),
      thickness: r % 3 === 0 ? 2.1 : 1.3,
      opacity: Number((0.32 + depthNorm * 0.64).toFixed(3)),
      depth: Number(depthNorm.toFixed(3)),
    });
  }

  return slices;
}
