import { CornerQuad, Point2D } from '../types';

export interface FiducialDetectionResult {
  corners: CornerQuad;
  autoDetected: boolean;
  confidence: number;
  warnings: string[];
}

interface CandidateHit {
  x: number;
  y: number;
  size: number;
  score: number;
}

/**
 * Converts RGBA pixels to grayscale luminance and creates an adaptive binary mask
 * using an integral image (Bradley-Roth style local mean thresholding).
 */
export function buildAdaptiveBinaryMask(
  imageData: ImageData,
): { binary: Uint8Array; gray: Uint8Array; width: number; height: number } {
  const { width, height, data } = imageData;
  const total = width * height;
  const gray = new Uint8Array(total);
  const integral = new Float64Array(total);

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x;
      const p = idx * 4;
      const lum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      gray[idx] = lum;
      rowSum += lum;
      integral[idx] = (y > 0 ? integral[idx - width] : 0) + rowSum;
    }
  }

  const binary = new Uint8Array(total);
  const halfWin = Math.max(12, Math.round(Math.min(width, height) * 0.042));

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - halfWin);
    const y2 = Math.min(height - 1, y + halfWin);
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - halfWin);
      const x2 = Math.min(width - 1, x + halfWin);

      const count = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[y2 * width + x2] -
        (y1 > 0 ? integral[(y1 - 1) * width + x2] : 0) -
        (x1 > 0 ? integral[y2 * width + (x1 - 1)] : 0) +
        (y1 > 0 && x1 > 0 ? integral[(y1 - 1) * width + (x1 - 1)] : 0);

      const localMean = sum / count;
      const threshold = Math.min(localMean * 0.86, localMean - 12);
      const idx = rowOffset + x;
      binary[idx] = gray[idx] < threshold ? 1 : 0;
    }
  }

  return { binary, gray, width, height };
}

/**
 * Checks whether five consecutive [dark, light, dark, light, dark] run lengths
 * match our nested square fiducial proportions (roughly 14 : 12 : 18 : 12 : 14).
 */
function checkFinderPatternRuns(
  d1: number,
  w1: number,
  d2: number,
  w2: number,
  d3: number,
  minSize: number,
  maxSize: number,
): number {
  const total = d1 + w1 + d2 + w2 + d3;
  if (total < minSize || total > maxSize) return 0;

  // Expected fractions: [0.20, 0.17, 0.26, 0.17, 0.20]
  const f1 = d1 / total;
  const f2 = w1 / total;
  const f3 = d2 / total;
  const f4 = w2 / total;
  const f5 = d3 / total;

  if (f1 < 0.08 || f1 > 0.36) return 0;
  if (f2 < 0.07 || f2 > 0.34) return 0;
  if (f3 < 0.11 || f3 > 0.44) return 0;
  if (f4 < 0.07 || f4 > 0.34) return 0;
  if (f5 < 0.08 || f5 > 0.36) return 0;

  // Symmetry checks
  const outerRatio = Math.max(d1, d3) / Math.max(1, Math.min(d1, d3));
  const whiteRatio = Math.max(w1, w2) / Math.max(1, Math.min(w1, w2));
  if (outerRatio > 2.2 || whiteRatio > 2.2) return 0;

  const err =
    Math.abs(f1 - 0.2) +
    Math.abs(f2 - 0.17) +
    Math.abs(f3 - 0.26) +
    Math.abs(f4 - 0.17) +
    Math.abs(f5 - 0.2);

  return Math.max(0.05, 1 - err * 1.4);
}

/**
 * Walks along a directional ray (dx, dy) from (cx, cy) through the binary image
 * and verifies that (cx, cy) sits inside a [dark, light, dark, light, dark] slice.
 */
function verifyCrossRay(
  binary: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  expectedHalfSpan: number,
  minSize: number,
  maxSize: number,
): { ok: boolean; centerOffset: number; span: number; score: number } {
  const maxSteps = Math.ceil(expectedHalfSpan * 1.85);
  const rx = Math.round(cx);
  const ry = Math.round(cy);

  if (rx < 0 || ry < 0 || rx >= width || ry >= height) {
    return { ok: false, centerOffset: 0, span: 0, score: 0 };
  }
  if (binary[ry * width + rx] !== 1) {
    return { ok: false, centerOffset: 0, span: 0, score: 0 };
  }

  const walkDirection = (stepX: number, stepY: number) => {
    let core = 0;
    let white = 0;
    let outer = 0;
    let stage = 0; // 0 = inner core, 1 = white ring, 2 = outer black border

    for (let s = 1; s <= maxSteps; s++) {
      const px = Math.round(cx + stepX * s);
      const py = Math.round(cy + stepY * s);
      if (px < 0 || py < 0 || px >= width || py >= height) break;
      const val = binary[py * width + px];

      if (stage === 0) {
        if (val === 1) core++;
        else {
          stage = 1;
          white = 1;
        }
      } else if (stage === 1) {
        if (val === 0) white++;
        else {
          stage = 2;
          outer = 1;
        }
      } else {
        if (val === 1) outer++;
        else break;
      }
    }

    return { core, white, outer, completed: stage === 2 && outer > 0 };
  };

  const pos = walkDirection(dx, dy);
  const neg = walkDirection(-dx, -dy);

  if (!pos.completed || !neg.completed) {
    return { ok: false, centerOffset: 0, span: 0, score: 0 };
  }

  const d1 = neg.outer;
  const w1 = neg.white;
  const d2 = neg.core + 1 + pos.core;
  const w2 = pos.white;
  const d3 = pos.outer;

  const scale = Math.hypot(dx, dy);
  const score = checkFinderPatternRuns(
    d1 * scale,
    w1 * scale,
    d2 * scale,
    w2 * scale,
    d3 * scale,
    minSize,
    maxSize,
  );
  if (score <= 0) {
    return { ok: false, centerOffset: 0, span: 0, score: 0 };
  }

  const negSpan = neg.core + neg.white + neg.outer;
  const posSpan = pos.core + pos.white + pos.outer;
  const span = (negSpan + 1 + posSpan) * scale;
  const centerOffset = (posSpan - negSpan) * 0.5;

  return { ok: true, centerOffset, span, score };
}

function clusterHits(hits: CandidateHit[]): CandidateHit[] {
  const sorted = [...hits].sort((a, b) => b.score - a.score);
  const clusters: Array<{ sumX: number; sumY: number; sumSize: number; sumW: number; maxScore: number; count: number }> = [];

  for (const h of sorted) {
    let matched = false;
    for (const c of clusters) {
      const cx = c.sumX / c.sumW;
      const cy = c.sumY / c.sumW;
      const cSize = c.sumSize / c.sumW;
      const dist = Math.hypot(h.x - cx, h.y - cy);
      if (dist <= Math.max(14, cSize * 0.45)) {
        const w = h.score;
        c.sumX += h.x * w;
        c.sumY += h.y * w;
        c.sumSize += h.size * w;
        c.sumW += w;
        c.maxScore = Math.max(c.maxScore, h.score);
        c.count += 1;
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({
        sumX: h.x * h.score,
        sumY: h.y * h.score,
        sumSize: h.size * h.score,
        sumW: h.score,
        maxScore: h.score,
        count: 1,
      });
    }
  }

  return clusters
    .map((c) => ({
      x: c.sumX / c.sumW,
      y: c.sumY / c.sumW,
      size: c.sumSize / c.sumW,
      score: c.maxScore * Math.min(1.5, 0.8 + c.count * 0.12),
    }))
    .sort((a, b) => b.score - a.score);
}

function assignQuadFromFour(pts: Point2D[]): CornerQuad {
  let tl = pts[0];
  let tr = pts[0];
  let bl = pts[0];
  let br = pts[0];

  let minSum = Infinity;
  let maxSum = -Infinity;
  let maxDiff = -Infinity;
  let minDiff = Infinity;

  for (const p of pts) {
    const sum = p.x + p.y;
    const diff = p.x - p.y;
    if (sum < minSum) {
      minSum = sum;
      tl = p;
    }
    if (sum > maxSum) {
      maxSum = sum;
      br = p;
    }
    if (diff > maxDiff) {
      maxDiff = diff;
      tr = p;
    }
    if (diff < minDiff) {
      minDiff = diff;
      bl = p;
    }
  }

  return { tl, tr, bl, br };
}

function isValidQuad(quad: CornerQuad, imgW: number, imgH: number): { valid: boolean; areaScore: number } {
  const uniq = new Set([
    `${Math.round(quad.tl.x)},${Math.round(quad.tl.y)}`,
    `${Math.round(quad.tr.x)},${Math.round(quad.tr.y)}`,
    `${Math.round(quad.bl.x)},${Math.round(quad.bl.y)}`,
    `${Math.round(quad.br.x)},${Math.round(quad.br.y)}`,
  ]);
  if (uniq.size < 4) return { valid: false, areaScore: 0 };

  const topW = Math.hypot(quad.tr.x - quad.tl.x, quad.tr.y - quad.tl.y);
  const botW = Math.hypot(quad.br.x - quad.bl.x, quad.br.y - quad.bl.y);
  const leftH = Math.hypot(quad.bl.x - quad.tl.x, quad.bl.y - quad.tl.y);
  const rightH = Math.hypot(quad.br.x - quad.tr.x, quad.br.y - quad.tr.y);

  const minSide = Math.min(imgW, imgH) * 0.25;
  if (topW < minSide || botW < minSide || leftH < minSide || rightH < minSide) {
    return { valid: false, areaScore: 0 };
  }

  // Opposite edges & diagonals should match real handheld perspective (rejects jittery off-sheet false quads)
  if (Math.max(topW, botW) / Math.min(topW, botW) > 1.48) return { valid: false, areaScore: 0 };
  if (Math.max(leftH, rightH) / Math.min(leftH, rightH) > 1.48) return { valid: false, areaScore: 0 };

  const diag1 = Math.hypot(quad.br.x - quad.tl.x, quad.br.y - quad.tl.y);
  const diag2 = Math.hypot(quad.bl.x - quad.tr.x, quad.bl.y - quad.tr.y);
  if (Math.max(diag1, diag2) / Math.min(diag1, diag2) > 1.42) {
    return { valid: false, areaScore: 0 };
  }

  // Sheet fiducial aspect ratio ranges from ~0.91 (compact 20Q) to ~1.35 (50Q)
  const avgW = (topW + botW) / 2;
  const avgH = (leftH + rightH) / 2;
  const aspect = avgH / avgW;
  if (aspect < 0.72 || aspect > 1.95) return { valid: false, areaScore: 0 };

  // Cross-product convexity check (tl->tr->br->bl clockwise in screen coords)
  const cross = (a: Point2D, b: Point2D, c: Point2D) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

  const c1 = cross(quad.tl, quad.tr, quad.br);
  const c2 = cross(quad.tr, quad.br, quad.bl);
  const c3 = cross(quad.br, quad.bl, quad.tl);
  const c4 = cross(quad.bl, quad.tl, quad.tr);

  if (c1 <= 0 || c2 <= 0 || c3 <= 0 || c4 <= 0) {
    return { valid: false, areaScore: 0 };
  }

  const area = 0.5 * (Math.abs(c1) + Math.abs(c3));
  // Neutral penalty across compact 20Q/25Q (~0.86-1.02) and tall 50Q/60Q (~1.42-1.55) sheets
  const inRange = aspect >= 0.80 && aspect <= 1.62;
  const aspectPenalty = inRange ? 1 : 1 / (1 + Math.min(Math.abs(aspect - 0.80), Math.abs(aspect - 1.62)));
  return { valid: true, areaScore: area * aspectPenalty };
}

/**
 * Fast solid-black-square corner marker detector (for QuiZnap-style KeyPop sheets).
 * Finds isolated dark square blocks surrounded by bright paper background.
 */
function detectSolidSquareHits(
  binary: Uint8Array,
  width: number,
  height: number,
  minSize: number,
  maxSize: number,
): CandidateHit[] {
  const hits: CandidateHit[] = [];
  const step = Math.max(2, Math.round(minSize * 0.3));
  const minRun = Math.max(8, Math.round(minSize * 0.72));
  const maxRun = Math.round(maxSize * 1.1);

  for (let y = 6; y < height - 6; y += step) {
    const rowOffset = y * width;
    let x = 2;
    while (x < width - 2) {
      if (binary[rowOffset + x] !== 1) {
        x++;
        continue;
      }
      const startX = x;
      while (x < width - 1 && binary[rowOffset + x] === 1) {
        x++;
      }
      const endX = x - 1;
      const spanH = endX - startX + 1;

      if (spanH < minRun || spanH > maxRun) continue;
      // Must be bounded by white paper on both sides of the horizontal run
      if (startX < 3 || endX > width - 4) continue;
      if (binary[rowOffset + startX - 2] !== 0 || binary[rowOffset + endX + 2] !== 0) continue;

      const cx = Math.round((startX + endX) * 0.5);

      // Measure vertical span at cx
      let topY = y;
      while (topY > 1 && y - topY < maxRun && binary[(topY - 1) * width + cx] === 1) {
        topY--;
      }
      let botY = y;
      while (botY < height - 2 && botY - y < maxRun && binary[(botY + 1) * width + cx] === 1) {
        botY++;
      }
      const spanV = botY - topY + 1;
      if (spanV < minRun || spanV > maxRun) continue;

      const ratio = Math.max(spanH, spanV) / Math.max(1, Math.min(spanH, spanV));
      if (ratio > 1.45) continue;

      const cy = Math.round((topY + botY) * 0.5);
      const size = (spanH + spanV) * 0.5;

      // Verify solid dark fill inside inner 60% box (reject hollow/text/bubble clusters)
      const halfInner = Math.max(3, Math.round(size * 0.28));
      let darkCount = 0;
      let totalCount = 0;
      for (let yy = Math.max(0, cy - halfInner); yy <= Math.min(height - 1, cy + halfInner); yy += 2) {
        for (let xx = Math.max(0, cx - halfInner); xx <= Math.min(width - 1, cx + halfInner); xx += 2) {
          if (binary[yy * width + xx] === 1) darkCount++;
          totalCount++;
        }
      }
      const fillDensity = totalCount > 0 ? darkCount / totalCount : 0;
      if (fillDensity < 0.80) continue;

      // Distinguish solid SQUARES from filled circular bubbles by checking the 4 box corners:
      // A square fills its diagonal corners; a circle leaves them white.
      const cornerOff = Math.max(2, Math.round(size * 0.36));
      let darkCorners = 0;
      const boxCorners: Array<[number, number]> = [
        [cx - cornerOff, cy - cornerOff],
        [cx + cornerOff, cy - cornerOff],
        [cx - cornerOff, cy + cornerOff],
        [cx + cornerOff, cy + cornerOff],
      ];
      for (const [bx, by] of boxCorners) {
        if (bx >= 0 && bx < width && by >= 0 && by < height && binary[by * width + bx] === 1) {
          darkCorners++;
        }
      }
      if (darkCorners < 3) continue;

      // Verify bright paper margin outside all 4 edges (reject dark table/edges)
      const pad = Math.max(4, Math.round(size * 0.68));
      let clearSides = 0;
      const probes: Array<[number, number]> = [
        [cx - pad, cy],
        [cx + pad, cy],
        [cx, cy - pad],
        [cx, cy + pad],
      ];
      for (const [px, py] of probes) {
        if (px >= 0 && px < width && py >= 0 && py < height && binary[py * width + px] === 0) {
          clearSides++;
        }
      }
      if (clearSides < 3) continue;

      const squareScore = 1 - Math.abs(1 - ratio) * 0.4;
      const cornerBonus = darkCorners / 4;
      // Favor larger square markers over small text/checkbox artifacts
      const sizeWeight = Math.min(1.6, Math.max(0.6, size / 28));
      const score = (fillDensity * 0.45 + squareScore * 0.25 + cornerBonus * 0.30) * sizeWeight;
      hits.push({ x: cx, y: cy, size, score });
    }
  }

  return hits;
}

function findBestQuadFromClustered(
  clustered: CandidateHit[],
  width: number,
  height: number,
): { quad: CornerQuad; confidence: number } | null {
  if (clustered.length < 4) return null;
  const topN = clustered.slice(0, 14);
  let bestQuad: CornerQuad | null = null;
  let bestMetric = -1;

  for (let a = 0; a < topN.length; a++) {
    for (let b = a + 1; b < topN.length; b++) {
      for (let c = b + 1; c < topN.length; c++) {
        for (let d = c + 1; d < topN.length; d++) {
          const candidatePts = [topN[a], topN[b], topN[c], topN[d]];
          const quad = assignQuadFromFour(candidatePts);
          const check = isValidQuad(quad, width, height);
          if (!check.valid) continue;

          const sizes = candidatePts.map((p) => p.size);
          const sizeRatio = Math.max(...sizes) / Math.max(1, Math.min(...sizes));
          if (sizeRatio > 1.65) continue;

          const scoreSum = topN[a].score + topN[b].score + topN[c].score + topN[d].score;
          const metric = check.areaScore * scoreSum;
          if (metric > bestMetric) {
            bestMetric = metric;
            bestQuad = quad;
          }
        }
      }
    }
  }

  return bestQuad ? { quad: bestQuad, confidence: 0.96 } : null;
}

/**
 * Automatically locates the 4 corner fiducial markers (solid black squares OR nested squares).
 */
export function detectFiducialCorners(imageData: ImageData): FiducialDetectionResult {
  const { binary, width, height } = buildAdaptiveBinaryMask(imageData);
  const minDim = Math.min(width, height);
  // Allow smaller fiducials so sheets held farther away (or smaller on screen) still lock reliably
  const minSize = Math.max(10, Math.round(minDim * 0.012));
  const maxSize = Math.round(minDim * 0.16);

  const hits: CandidateHit[] = [];
  const rowStep = width > 700 ? 2 : 1;

  for (let y = 4; y < height - 4; y += rowStep) {
    const rowOffset = y * width;
    // Collect run lengths along row y
    const runs: Array<{ val: number; len: number; endX: number }> = [];
    let curVal = binary[rowOffset];
    let curLen = 1;

    for (let x = 1; x < width; x++) {
      const val = binary[rowOffset + x];
      if (val === curVal) {
        curLen++;
      } else {
        runs.push({ val: curVal, len: curLen, endX: x - 1 });
        curVal = val;
        curLen = 1;
      }
    }
    runs.push({ val: curVal, len: curLen, endX: width - 1 });

    for (let i = 0; i <= runs.length - 5; i++) {
      if (
        runs[i].val !== 1 ||
        runs[i + 1].val !== 0 ||
        runs[i + 2].val !== 1 ||
        runs[i + 3].val !== 0 ||
        runs[i + 4].val !== 1
      ) {
        continue;
      }

      const d1 = runs[i].len;
      const w1 = runs[i + 1].len;
      const d2 = runs[i + 2].len;
      const w2 = runs[i + 3].len;
      const d3 = runs[i + 4].len;

      const hScore = checkFinderPatternRuns(d1, w1, d2, w2, d3, minSize, maxSize);
      if (hScore <= 0) continue;

      const spanH = d1 + w1 + d2 + w2 + d3;
      const startX = runs[i].endX - d1 + 1;
      const cx = startX + spanH * 0.5;

      // Cross-verify vertically at cx
      const vCheck = verifyCrossRay(
        binary,
        width,
        height,
        cx,
        y,
        0,
        1,
        spanH * 0.5,
        minSize,
        maxSize,
      );
      if (!vCheck.ok) continue;

      const refinedY = y + vCheck.centerOffset;
      const spanRatio = Math.max(spanH, vCheck.span) / Math.max(1, Math.min(spanH, vCheck.span));
      if (spanRatio > 1.75) continue;

      // Cross-verify diagonals to eliminate grid intersections / text artifacts
      const dCheck1 = verifyCrossRay(
        binary,
        width,
        height,
        cx,
        refinedY,
        1,
        1,
        spanH * 0.72,
        minSize * 1.15,
        maxSize * 1.6,
      );
      const dCheck2 = verifyCrossRay(
        binary,
        width,
        height,
        cx,
        refinedY,
        1,
        -1,
        spanH * 0.72,
        minSize * 1.15,
        maxSize * 1.6,
      );

      if (!dCheck1.ok && !dCheck2.ok) continue;

      const combinedScore =
        hScore * 0.35 +
        vCheck.score * 0.35 +
        (dCheck1.ok ? dCheck1.score : 0) * 0.15 +
        (dCheck2.ok ? dCheck2.score : 0) * 0.15;

      hits.push({
        x: cx,
        y: refinedY,
        size: (spanH + vCheck.span) * 0.5,
        score: combinedScore,
      });
    }
  }

  const clusteredNested = clusterHits(hits);
  const bestNested = findBestQuadFromClustered(clusteredNested, width, height);
  if (bestNested) {
    return {
      corners: bestNested.quad,
      autoDetected: true,
      confidence: bestNested.confidence,
      warnings: [],
    };
  }

  // Try fast solid black square corner markers (KeyPop QuiZnap-style sheets)
  const solidHits = detectSolidSquareHits(binary, width, height, minSize, maxSize);
  const clusteredSolid = clusterHits(solidHits);
  const bestSolid = findBestQuadFromClustered(clusteredSolid, width, height);
  if (bestSolid) {
    return {
      corners: bestSolid.quad,
      autoDetected: true,
      confidence: bestSolid.confidence,
      warnings: [],
    };
  }

  const clustered = clusteredSolid.length >= clusteredNested.length ? clusteredSolid : clusteredNested;

  // Fallback: if 3 corners were found, estimate the 4th via parallelogram rule
  if (clustered.length === 3) {
    const pts = clustered;
    // Assign each point to closest quadrant of the image
    const qMap: Partial<Record<'tl' | 'tr' | 'bl' | 'br', Point2D>> = {};
    for (const p of pts) {
      const isRight = p.x > width / 2;
      const isBottom = p.y > height / 2;
      const key = `${isBottom ? 'b' : 't'}${isRight ? 'r' : 'l'}` as keyof CornerQuad;
      if (!qMap[key]) qMap[key] = { x: p.x, y: p.y };
    }

    if (qMap.tl && qMap.tr && qMap.bl && !qMap.br) {
      qMap.br = { x: qMap.tr.x + qMap.bl.x - qMap.tl.x, y: qMap.tr.y + qMap.bl.y - qMap.tl.y };
    } else if (qMap.tl && qMap.tr && qMap.br && !qMap.bl) {
      qMap.bl = { x: qMap.tl.x + qMap.br.x - qMap.tr.x, y: qMap.tl.y + qMap.br.y - qMap.tr.y };
    } else if (qMap.tl && qMap.bl && qMap.br && !qMap.tr) {
      qMap.tr = { x: qMap.tl.x + qMap.br.x - qMap.bl.x, y: qMap.tl.y + qMap.br.y - qMap.bl.y };
    } else if (qMap.tr && qMap.bl && qMap.br && !qMap.tl) {
      qMap.tl = { x: qMap.tr.x + qMap.bl.x - qMap.br.x, y: qMap.tr.y + qMap.bl.y - qMap.br.y };
    }

    if (qMap.tl && qMap.tr && qMap.bl && qMap.br) {
      const quad: CornerQuad = { tl: qMap.tl, tr: qMap.tr, bl: qMap.bl, br: qMap.br };
      const check = isValidQuad(quad, width, height);
      if (check.valid) {
        return {
          corners: quad,
          autoDetected: true,
          confidence: 0.72,
          warnings: [
            'Only 3 corner markers were clearly detected; the 4th corner was estimated. Drag corner handles if alignment looks slightly off.',
          ],
        };
      }
    }
  }

  // Final fallback: default inset corners so user can manually align
  const marginX = width * 0.075;
  const marginY = height * 0.053;
  return {
    corners: {
      tl: { x: marginX, y: marginY },
      tr: { x: width - marginX, y: marginY },
      bl: { x: marginX, y: height - marginY },
      br: { x: width - marginX, y: height - marginY },
    },
    autoDetected: false,
    confidence: 0,
    warnings: [
      'Could not automatically detect all 4 corner alignment squares. Adjust the 4 corner handles on the image and click "Re-scan Sheet", or upload a clearer photo with all 4 corner markers visible.',
    ],
  };
}

export interface CornerMatchedState {
  tl: boolean;
  tr: boolean;
  bl: boolean;
  br: boolean;
}

export interface GuideBox {
  tl: Point2D;
  tr: Point2D;
  bl: Point2D;
  br: Point2D;
  toleranceRadius: number;
}

export interface GuidedFiducialDetectionResult extends FiducialDetectionResult {
  cornerMatched: CornerMatchedState;
}

/**
 * ROI-guided corner detector for live camera scanning with 4 flexible green corner boxes.
 * Searches inside generous tolerance zones around the 4 green boxes first (zero jitter, fast),
 * and also reports per-corner match status so each green box lights up as its marker enters.
 */
export function detectFiducialCornersGuided(
  imageData: ImageData,
  guide?: GuideBox,
): GuidedFiducialDetectionResult {
  if (!guide) {
    const full = detectFiducialCorners(imageData);
    return {
      ...full,
      cornerMatched: {
        tl: full.autoDetected,
        tr: full.autoDetected,
        bl: full.autoDetected,
        br: full.autoDetected,
      },
    };
  }

  const { binary, width, height } = buildAdaptiveBinaryMask(imageData);
  const minDim = Math.min(width, height);
  const minSize = Math.max(10, Math.round(minDim * 0.012));
  const maxSize = Math.round(minDim * 0.16);

  const solidHits = clusterHits(detectSolidSquareHits(binary, width, height, minSize, maxSize));
  const tol = guide.toleranceRadius;

  const pickBestInZone = (pool: CandidateHit[], target: Point2D): CandidateHit | null => {
    let best: CandidateHit | null = null;
    let bestScore = -1;
    for (const h of pool) {
      const d = Math.hypot(h.x - target.x, h.y - target.y);
      if (d <= tol) {
        const distBonus = 1 - d / (tol * 1.4);
        const s = h.score * distBonus;
        if (s > bestScore) {
          bestScore = s;
          best = h;
        }
      }
    }
    return best;
  };

  let tlHit = pickBestInZone(solidHits, guide.tl);
  let trHit = pickBestInZone(solidHits, guide.tr);
  let blHit = pickBestInZone(solidHits, guide.bl);
  let brHit = pickBestInZone(solidHits, guide.br);

  // Fallback: if solid-square markers did not match all 4 boxes, also check nested-square
  // fiducials so both newer solid-square and older nested-square sheets lock in live mode.
  if (!(tlHit && trHit && blHit && brHit)) {
    const nestedHits: CandidateHit[] = [];
    const rowStep = width > 700 ? 2 : 1;
    for (let y = 4; y < height - 4; y += rowStep) {
      const rowOffset = y * width;
      const runs: Array<{ val: number; len: number; endX: number }> = [];
      let curVal = binary[rowOffset];
      let curLen = 1;
      for (let x = 1; x < width; x++) {
        const val = binary[rowOffset + x];
        if (val === curVal) curLen++;
        else {
          runs.push({ val: curVal, len: curLen, endX: x - 1 });
          curVal = val;
          curLen = 1;
        }
      }
      runs.push({ val: curVal, len: curLen, endX: width - 1 });
      for (let i = 0; i <= runs.length - 5; i++) {
        if (
          runs[i].val !== 1 ||
          runs[i + 1].val !== 0 ||
          runs[i + 2].val !== 1 ||
          runs[i + 3].val !== 0 ||
          runs[i + 4].val !== 1
        ) {
          continue;
        }
        const d1 = runs[i].len;
        const w1 = runs[i + 1].len;
        const d2 = runs[i + 2].len;
        const w2 = runs[i + 3].len;
        const d3 = runs[i + 4].len;
        const hScore = checkFinderPatternRuns(d1, w1, d2, w2, d3, minSize, maxSize);
        if (hScore <= 0) continue;
        const spanH = d1 + w1 + d2 + w2 + d3;
        const startX = runs[i].endX - d1 + 1;
        const cx = startX + spanH * 0.5;
        const vCheck = verifyCrossRay(binary, width, height, cx, y, 0, 1, spanH * 0.5, minSize, maxSize);
        if (!vCheck.ok) continue;
        const refinedY = y + vCheck.centerOffset;
        const spanRatio = Math.max(spanH, vCheck.span) / Math.max(1, Math.min(spanH, vCheck.span));
        if (spanRatio > 1.75) continue;
        nestedHits.push({
          x: cx,
          y: refinedY,
          size: (spanH + vCheck.span) * 0.5,
          score: hScore * 0.5 + vCheck.score * 0.5,
        });
      }
    }
    if (nestedHits.length >= 4) {
      const clusteredNested = clusterHits(nestedHits);
      const nTl = pickBestInZone(clusteredNested, guide.tl);
      const nTr = pickBestInZone(clusteredNested, guide.tr);
      const nBl = pickBestInZone(clusteredNested, guide.bl);
      const nBr = pickBestInZone(clusteredNested, guide.br);
      const solidCount = [tlHit, trHit, blHit, brHit].filter(Boolean).length;
      const nestedCount = [nTl, nTr, nBl, nBr].filter(Boolean).length;
      if (nestedCount > solidCount) {
        tlHit = nTl;
        trHit = nTr;
        blHit = nBl;
        brHit = nBr;
      }
    }
  }

  const cornerMatched: CornerMatchedState = {
    tl: Boolean(tlHit),
    tr: Boolean(trHit),
    bl: Boolean(blHit),
    br: Boolean(brHit),
  };

  if (tlHit && trHit && blHit && brHit) {
    const sizes = [tlHit.size, trHit.size, blHit.size, brHit.size];
    const sizeRatio = Math.max(...sizes) / Math.max(1, Math.min(...sizes));
    const quad: CornerQuad = {
      tl: { x: tlHit.x, y: tlHit.y },
      tr: { x: trHit.x, y: trHit.y },
      bl: { x: blHit.x, y: blHit.y },
      br: { x: brHit.x, y: brHit.y },
    };
    const check = isValidQuad(quad, width, height);
    if (sizeRatio <= 1.65 && check.valid) {
      return {
        corners: quad,
        autoDetected: true,
        confidence: 0.98,
        cornerMatched,
        warnings: [],
      };
    }
  }

  // Strict 4-box alignment: only trigger when all 4 corners are inside their green target boxes
  const marginX = width * 0.075;
  const marginY = height * 0.053;
  return {
    corners: {
      tl: { x: marginX, y: marginY },
      tr: { x: width - marginX, y: marginY },
      bl: { x: marginX, y: height - marginY },
      br: { x: width - marginX, y: height - marginY },
    },
    autoDetected: false,
    confidence: 0,
    cornerMatched,
    warnings: [],
  };
}

