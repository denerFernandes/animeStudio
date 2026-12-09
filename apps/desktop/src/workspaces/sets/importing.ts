import { host } from "../../host";
import { basename, join } from "../../host/path";
import { FOLDERS } from "../../project/paths";
import { projectStore } from "../../project/store";
import { type ImportedArt, IMAGE_MIME, artKind, embeddedBytes, imageSize, imageToArt, svgFileToArt, toBase64 } from "./art";

/**
 * Importing art from disk through the host: an SVG drawing or an image is copied into the
 * project's `assets/` folder (kept with the project, listed in the set's editor state) and turned
 * into art the engine draws everywhere (SVG inlined, images embedded; see `art.ts`).
 */

export const ART_FILTERS = [
  { name: "Drawings and images", extensions: ["svg", "png", "jpg", "jpeg", "gif", "webp"] },
  { name: "SVG drawing", extensions: ["svg"] },
  { name: "Image", extensions: ["png", "jpg", "jpeg", "gif", "webp"] },
];

/** Above this, the set file grows large: say so. */
export const LARGE_EMBED = 2 * 1024 * 1024;

export interface ImportResult extends ImportedArt {
  /** The copy in the project, project-relative (`assets/tree.svg`). */
  asset: string;
  /** The file's name without its extension (an id to start from). */
  stem: string;
  /** Bytes of embedded image data. */
  embedded: number;
}

/** A free project-relative path in `assets/` for a file name. */
async function freeAsset(dir: string, name: string): Promise<string> {
  const clean = name.replace(/[^\w.-]+/g, "-");
  const dot = clean.lastIndexOf(".");
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  for (let i = 1; ; i++) {
    const rel = `${FOLDERS.assets}/${i === 1 ? stem : `${stem}-${i}`}${ext}`;
    if (!(await host().exists(join(dir, rel)))) return rel;
  }
}

/** Decodes an image to learn its size when its header did not say (the browser does the rest). */
async function decodedSize(bytes: Uint8Array, mime: string): Promise<{ width: number; height: number }> {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const bmp = await createImageBitmap(blob);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close();
  return size;
}

/** Imports one file (absolute path, from `host().pickFile`) as art; `prefix` namespaces an SVG's ids. */
export async function importArtFile(path: string, prefix: string): Promise<ImportResult> {
  const dir = projectStore().getState().dir;
  if (!dir) throw new Error("No project is open.");
  const name = basename(path);
  const kind = artKind(name);
  if (!kind) throw new Error(`${name} is not an SVG drawing or an image (PNG, JPEG, GIF, WebP).`);
  const bytes = await host().readBytes(path);
  const stem = name.replace(/\.[^.]+$/, "");
  let art: ImportedArt;
  if (kind === "svg") art = svgFileToArt(new TextDecoder().decode(bytes), prefix);
  else {
    const ext = name.toLowerCase().split(".").pop()!;
    const mime = IMAGE_MIME[ext];
    const size = imageSize(bytes) ?? (await decodedSize(bytes, mime));
    art = imageToArt(mime, toBase64(bytes), size.width, size.height);
  }
  const asset = await freeAsset(dir, name);
  await host().writeBytes(join(dir, asset), bytes);
  return { ...art, asset, stem, embedded: embeddedBytes(art.art) };
}

/** Asks for a drawing or an image and imports it; null when cancelled. */
export async function pickArt(prefix: (stem: string) => string): Promise<ImportResult | null> {
  const picked = await host().pickFile({ title: "Choose an SVG drawing or an image", filters: ART_FILTERS });
  const path = picked?.[0];
  if (!path) return null;
  const stem = basename(path).replace(/\.[^.]+$/, "");
  return importArtFile(path, prefix(stem));
}
