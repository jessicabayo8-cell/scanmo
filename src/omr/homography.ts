import { CornerQuad, Point2D } from '../types';

/** 3x3 row-major projective homography matrix. */
export type Matrix3x3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

/**
 * Solves an 8x8 linear system Ax = b using Gaussian elimination with partial pivoting.
 */
function solveLinear8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }

    if (maxAbs < 1e-10) {
      throw new Error('Degenerate corner configuration: cannot solve homography.');
    }

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) {
      M[col][c] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes the 3x3 homography H mapping source points (dst/canonical) -> target points (src/image),
 * so that for each canonical coordinate (u, v), we can sample image coordinates (x, y).
 */
export function computeHomography(
  canonicalPts: readonly Point2D[],
  imagePts: readonly Point2D[],
): Matrix3x3 {
  if (canonicalPts.length !== 4 || imagePts.length !== 4) {
    throw new Error('Exactly 4 point correspondences are required.');
  }

  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = canonicalPts[i];
    const { x, y } = imagePts[i];

    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);

    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const h = solveLinear8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H: Matrix3x3, p: Point2D): Point2D {
  const denom = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(denom) < 1e-8) {
    return { x: 0, y: 0 };
  }
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / denom,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / denom,
  };
}

/**
 * Warps a source RGBA ImageData into a rectified canonical ImageData using bilinear sampling.
 */
export function warpPerspective(
  src: ImageData,
  canonicalCorners: CornerQuad,
  detectedCorners: CornerQuad,
  outWidth: number,
  outHeight: number,
): ImageData {
  const H = computeHomography(
    [canonicalCorners.tl, canonicalCorners.tr, canonicalCorners.br, canonicalCorners.bl],
    [detectedCorners.tl, detectedCorners.tr, detectedCorners.br, detectedCorners.bl],
  );

  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const srcData = src.data;
  const sw = src.width;
  const sh = src.height;

  for (let dy = 0; dy < outHeight; dy++) {
    const rowBase = dy * outWidth * 4;
    for (let dx = 0; dx < outWidth; dx++) {
      const denom = H[6] * dx + H[7] * dy + H[8];
      const sx = (H[0] * dx + H[1] * dy + H[2]) / denom;
      const sy = (H[3] * dx + H[4] * dy + H[5]) / denom;

      const outIdx = rowBase + dx * 4;

      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        out[outIdx] = 255;
        out[outIdx + 1] = 255;
        out[outIdx + 2] = 255;
        out[outIdx + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const fx1 = 1 - fx;
      const fy1 = 1 - fy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = fx1 * fy1;
      const w10 = fx * fy1;
      const w01 = fx1 * fy;
      const w11 = fx * fy;

      out[outIdx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[outIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      out[outIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      out[outIdx + 3] = 255;
    }
  }

  return new ImageData(out, outWidth, outHeight);
}
