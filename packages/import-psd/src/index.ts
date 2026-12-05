/**
 * `@anime-studio/import-psd`: layered raster drawings → animeStudio characters.
 *
 * Reads Photoshop documents (`.psd` / `.psb`, as written by Photoshop, Krita, GIMP, Photopea,
 * Affinity) and OpenRaster files (`.ora`, Krita / GIMP / MyPaint), and turns layers named with the
 * `import-svg` naming convention into a character document whose parts embed the layers' pixels as
 * `data:image/png` images. Pure TypeScript (one dependency, `fflate`, for zip and deflate): runs in
 * Node and in browsers.
 */
import { type LayeredImportOptions, type LayeredImportResult, layersToToon } from "./convert";
import type { LayeredImage } from "./layers";
import { readOra } from "./ora";
import { readPsd } from "./psd";

export { type LayeredImportOptions, type LayeredImportResult, layersToToon } from "./convert";
export type { Layer, LayeredImage } from "./layers";
export { readOra } from "./ora";
export { type Rgba, decodePng, encodePng, pngSize } from "./png";
export { readPsd } from "./psd";

/** Imports a Photoshop document (`.psd` / `.psb`) as a character. */
export function importPsd(bytes: Uint8Array | ArrayBuffer, opts: LayeredImportOptions = {}): LayeredImportResult {
  return layersToToon(readPsd(bytes), opts);
}

/** Imports an OpenRaster file (`.ora`) as a character. */
export function importOra(bytes: Uint8Array | ArrayBuffer, opts: LayeredImportOptions = {}): LayeredImportResult {
  return layersToToon(readOra(bytes), opts);
}

/** Which layered format some bytes are: `psd` (8BPS), `ora` (a zip), or undefined. */
export function layeredFormat(bytes: Uint8Array | ArrayBuffer): "psd" | "ora" | undefined {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53) return "psd";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "ora";
  return undefined;
}

/**
 * Reads a layered drawing whatever its format (detected from the bytes: a PSD's signature, an
 * OpenRaster zip). A Krita `.kra` is a zip too but stores its layers in Krita's own tiled format:
 * it is rejected with an error saying to save the drawing as `.ora` (Krita: File → Save As →
 * OpenRaster) or `.psd`.
 */
export function readLayered(bytes: Uint8Array | ArrayBuffer): LayeredImage {
  const format = layeredFormat(bytes);
  if (format === "psd") return readPsd(bytes);
  if (format === "ora") {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const head = new TextDecoder("latin1").decode(b.subarray(0, Math.min(b.length, 200)));
    if (head.includes("application/x-krita")) {
      throw new Error("Krita .kra files store layers in Krita's own format: save the drawing as OpenRaster (.ora) or Photoshop (.psd) and import that");
    }
    return readOra(bytes);
  }
  throw new Error("not a layered drawing (expected a PSD/PSB or an OpenRaster .ora file)");
}

/** Imports a PSD, PSB or ORA file as a character, detecting the format from its bytes. */
export function importLayered(bytes: Uint8Array | ArrayBuffer, opts: LayeredImportOptions = {}): LayeredImportResult {
  return layersToToon(readLayered(bytes), opts);
}
