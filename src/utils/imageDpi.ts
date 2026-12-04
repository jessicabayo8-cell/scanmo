/**
 * Embeds 300 DPI physical resolution metadata into a PNG or JPEG Blob
 * so a 1200 x 1800 px image opens and prints at exact 4R (4" x 6") dimensions.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function setPngDpi(buffer: ArrayBuffer, dpi: number): Blob {
  const src = new Uint8Array(buffer);
  const ppm = Math.round(dpi / 0.0254); // 300 DPI = 11811 pixels per meter

  // Build 21-byte pHYs chunk: length(4) + "pHYs"(4) + data(9) + crc(4)
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9, false); // data length
  chunk[4] = 0x70; // p
  chunk[5] = 0x48; // H
  chunk[6] = 0x59; // Y
  chunk[7] = 0x73; // s
  view.setUint32(8, ppm, false); // X px/unit
  view.setUint32(12, ppm, false); // Y px/unit
  chunk[16] = 1; // unit: meter
  view.setUint32(17, crc32(chunk.subarray(4, 17)), false);

  // Insert right after PNG signature (8 bytes) + IHDR chunk (25 bytes) = offset 33
  const insertOffset = 33;
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, insertOffset), 0);
  out.set(chunk, insertOffset);
  out.set(src.subarray(insertOffset), insertOffset + chunk.length);
  return new Blob([out], { type: 'image/png' });
}

function setJpegDpi(buffer: ArrayBuffer, dpi: number): Blob {
  const src = new Uint8Array(buffer);
  // Standard canvas JPEG starts with FF D8 FF E0 (SOI + APP0 JFIF)
  if (src.length >= 18 && src[0] === 0xff && src[1] === 0xd8 && src[2] === 0xff && src[3] === 0xe0) {
    const out = new Uint8Array(src);
    const view = new DataView(out.buffer);
    out[13] = 1; // units = pixels per inch
    view.setUint16(14, dpi, false);
    view.setUint16(16, dpi, false);
    return new Blob([out], { type: 'image/jpeg' });
  }
  return new Blob([src], { type: 'image/jpeg' });
}

export async function embedDpiMetadata(
  blob: Blob,
  format: 'png' | 'jpeg',
  dpi = 300,
): Promise<Blob> {
  const buf = await blob.arrayBuffer();
  return format === 'png' ? setPngDpi(buf, dpi) : setJpegDpi(buf, dpi);
}

/**
 * Compresses an annotated scanned sheet data URL into a crisp lightweight JPEG (~45-65 KB)
 * so it syncs quickly across mobile & website and renders in GradedSheetModal.
 */
export async function compressCapturedSheetUrl(
  dataUrl: string | undefined,
  maxWidth = 680,
  quality = 0.72,
): Promise<string | undefined> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return undefined;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = dataUrl;
    });
    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return undefined;
  }
}
