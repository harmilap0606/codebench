export type ScanlineSegment = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
};

export type PixelCluster = {
  id: string;
  x: number;
  y: number;
  size: number;
  opacity: number;
};

export type ScanlineSculpture = {
  width: number;
  height: number;
  blocks: PixelCluster[];
  lines: ScanlineSegment[];
};

/**
 * Deterministically samples a 2D signed-distance-like monochrome sculpture
 * (a monolithic pixel-block bracket/terminal emblem) into horizontal scanlines
 * and quantized pixel shading blocks, echoing high-contrast monochrome editorial
 * scanline art with zero randomness or hydration mismatch.
 */
export function buildCodebenchScanlineArt(
  width = 420,
  height = 520,
  rowStep = 6,
): ScanlineSculpture {
  const safeWidth = Math.max(120, Math.round(width));
  const safeHeight = Math.max(120, Math.round(height));
  const step = Math.max(3, Math.round(rowStep));

  const cx = safeWidth * 0.62;
  const cy = safeHeight * 0.5;
  const rx = safeWidth * 0.44;
  const ry = safeHeight * 0.4;

  const lines: ScanlineSegment[] = [];
  const blocks: PixelCluster[] = [];

  // Quantized soft monochrome contour blocks (back layer, subtle tonal depth)
  const blockSize = 18;
  for (let by = 16; by < safeHeight - 16; by += blockSize) {
    for (let bx = Math.round(safeWidth * 0.14); bx < safeWidth; bx += blockSize) {
      const nx = (bx + blockSize * 0.5 - cx) / rx;
      const ny = (by + blockSize * 0.5 - cy) / ry;
      const dist = Math.hypot(nx * 0.92, ny * 0.96);

      // Add a crisp top-right architectural notch & geometric ear/crest silhouette
      const inUpperCrest =
        nx > -0.68 && nx < -0.18 && ny > -1.08 && ny < -0.58 && (nx + 0.68) * 0.8 + (ny + 1.08) > 0.25;
      const inBody = dist < 0.98;

      if (!inBody && !inUpperCrest) continue;

      // Directional monochrome shading: bright paper highlight on left edge, deeper ink toward center-right
      const shade = inUpperCrest
        ? 0.08 + Math.max(0, 0.12 * (1 - Math.abs(nx + 0.44) * 2))
        : Math.max(0.03, Math.min(0.16, (1 - dist) * 0.18 + nx * 0.04));

      blocks.push({
        id: `blk-${bx}-${by}`,
        x: bx,
        y: by,
        size: blockSize,
        opacity: Number(shade.toFixed(3)),
      });
    }
  }

  // Crisp horizontal scanlines sliced across the silhouette + dark pixel "eye/cursor" cavity
  const cavityX = cx - rx * 0.16;
  const cavityY = cy - ry * 0.08;
  const cavityR = Math.min(rx, ry) * 0.24;

  for (let y = 24; y < safeHeight - 24; y += step) {
    const ny = (y - cy) / ry;
    const rowIndex = Math.floor(y / step);
    const wave = Math.sin(rowIndex * 0.55) * 0.06 + Math.cos(rowIndex * 1.3) * 0.035;

    // Upper crest scanlines
    if (ny > -1.06 && ny < -0.62) {
      const crestProgress = (ny + 1.06) / 0.44;
      const startX = Math.round(cx - rx * (0.64 - wave * 0.6));
      const spanW = Math.round(rx * (0.18 + crestProgress * 0.34));
      const strokeH = rowIndex % 3 === 0 ? 2 : 1.25;
      lines.push({
        id: `crest-${y}`,
        x: startX,
        y,
        width: Math.max(12, spanW),
        height: strokeH,
        opacity: Number((0.42 + crestProgress * 0.45).toFixed(3)),
      });
    }

    // Main monolithic body scanlines
    if (Math.abs(ny) < 0.94) {
      const halfSpan = Math.sqrt(Math.max(0, 1 - ny * ny));
      const leftEdge = cx - rx * (halfSpan * 0.72 + wave);
      const rightEdge = safeWidth;

      // Secondary feathered glitch-tick on the left edge for dissolution effect
      if (rowIndex % 2 === 0 && halfSpan > 0.35) {
        const tickW = Math.round(14 + (rowIndex % 5) * 7);
        const tickX = Math.max(12, Math.round(leftEdge - tickW - (rowIndex % 3) * 8));
        lines.push({
          id: `tick-${y}`,
          x: tickX,
          y,
          width: tickW,
          height: 1.1,
          opacity: Number((0.28 + (rowIndex % 4) * 0.12).toFixed(3)),
        });
      }

      const mainX = Math.max(24, Math.round(leftEdge));
      const mainW = Math.max(16, Math.round(rightEdge - mainX));
      const thickness = rowIndex % 4 === 0 ? 1.85 : 1.15;
      const opacity = Number((0.48 + (1 - Math.abs(ny)) * 0.38).toFixed(3));

      lines.push({
        id: `scan-${y}`,
        x: mainX,
        y,
        width: mainW,
        height: thickness,
        opacity,
      });
    }

    // Dense pixel core (chunky 8-bit dark terminal glyph block inside the sculpture)
    const dyCavity = y - cavityY;
    if (Math.abs(dyCavity) < cavityR) {
      const halfC = Math.sqrt(Math.max(0, cavityR * cavityR - dyCavity * dyCavity));
      const qx = Math.round((cavityX - halfC) / 6) * 6;
      const qw = Math.max(12, Math.round((halfC * 2) / 6) * 6);
      lines.push({
        id: `core-${y}`,
        x: qx,
        y: y - 1,
        width: qw,
        height: step + 0.5,
        opacity: 0.96,
      });
    }
  }

  // Pixel command prompt glyph `>_` carved in crisp solid black squares inside lower-right
  const glyphOriginX = Math.round(cx - rx * 0.48);
  const glyphOriginY = Math.round(cy + ry * 0.28);
  const px = 8;
  const promptCoords: Array<[number, number]> = [
    [0, 0],
    [1, 1],
    [2, 2],
    [1, 3],
    [0, 4],
    [4, 4],
    [5, 4],
    [6, 4],
  ];
  for (const [gx, gy] of promptCoords) {
    blocks.push({
      id: `glyph-${gx}-${gy}`,
      x: glyphOriginX + gx * px,
      y: glyphOriginY + gy * px,
      size: px,
      opacity: 0.92,
    });
  }

  return {
    width: safeWidth,
    height: safeHeight,
    blocks,
    lines,
  };
}
