import { type ToonDoc, validateToon } from "@anime-studio/core";
import { importLayered } from "@anime-studio/import-psd";
import { importSvg } from "@anime-studio/import-svg";

/**
 * Importing a character from a file (unit tested; run in the engine worker): a `.toon.json`
 * (validated by the engine), an SVG drawing (`@anime-studio/import-svg`) or a layered PSD / PSB /
 * ORA drawing (`@anime-studio/import-psd`). Both importers are plain TypeScript with no Node API, so
 * they run in the webview as they are.
 */

export type ImportKind = "toon" | "svg" | "layered";

/** The file types the import dialog offers. */
export const IMPORT_FILTERS = [
  { name: "Characters and drawings", extensions: ["json", "svg", "psd", "psb", "ora"] },
  { name: "animeStudio character", extensions: ["json"] },
  { name: "SVG drawing", extensions: ["svg"] },
  { name: "Layered drawing (PSD, PSB, ORA)", extensions: ["psd", "psb", "ora"] },
];

/** What a file is, from its name (`null`: not something the cast imports). */
export function importKindOf(name: string): ImportKind | null {
  const n = name.toLowerCase();
  if (n.endsWith(".json")) return "toon";
  if (n.endsWith(".svg")) return "svg";
  if (/\.(psd|psb|ora|kra)$/.test(n)) return "layered";
  return null;
}

/** A display name from a file name: "pip-the-frog.toon.json" → "Pip the frog". */
export function nameFromFile(file: string): string {
  const base = (file.split(/[\\/]/).pop() ?? file).replace(/\.(toon\.json|json|svg|psd|psb|ora|kra)$/i, "");
  const words = base.replace(/[-_.]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Imported";
}

export interface ImportedCharacter {
  doc: ToonDoc;
  /** Notes from the importer and the validator's warnings. */
  warnings: string[];
}

/** An import that cannot go on; `problems` are the validator's errors (shown as a list). */
export class ImportProblem extends Error {
  constructor(
    message: string,
    readonly problems: string[] = [],
  ) {
    super(problems.length ? `${message}\n${problems.join("\n")}` : message);
  }
}

const issueText = (i: { path: string; message: string }) => (i.path && i.path !== "(root)" ? `${i.path}: ${i.message}` : i.message);

function validated(doc: unknown, what: string, warnings: string[] = []): ImportedCharacter {
  const v = validateToon(doc);
  if (!v.ok) {
    const errors = v.issues.filter((i) => i.severity === "error");
    throw new ImportProblem(`${what} is not a valid character (${errors.length} error${errors.length === 1 ? "" : "s"}):`, errors.slice(0, 8).map(issueText).concat(errors.length > 8 ? [`… and ${errors.length - 8} more`] : []));
  }
  return { doc: v.value, warnings: [...warnings, ...v.issues.filter((i) => i.severity === "warning").map(issueText)] };
}

/** Imports one file's bytes as a character named `name` (the drawing importers' `name`; a `.toon.json` keeps its own). */
export function importCharacter(fileName: string, bytes: Uint8Array, name: string): ImportedCharacter {
  const kind = importKindOf(fileName);
  if (!kind) throw new ImportProblem(`${fileName} is not a character or a drawing the cast can import (use .toon.json, .svg, .psd, .psb or .ora).`);
  if (kind === "toon") {
    let doc: unknown;
    try {
      doc = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      throw new ImportProblem(`${fileName} is not valid JSON: ${(e as Error).message}`);
    }
    if (doc && typeof doc === "object" && "format" in doc && (doc as { format: unknown }).format !== "toon") {
      throw new ImportProblem(`${fileName} is a "${String((doc as { format: unknown }).format)}" document, not a character (format "toon").`);
    }
    return validated(doc, fileName);
  }
  if (kind === "svg") {
    let r: ReturnType<typeof importSvg>;
    try {
      r = importSvg(new TextDecoder().decode(bytes), { name });
    } catch (e) {
      throw new ImportProblem(`${fileName} could not be imported: ${(e as Error).message}`);
    }
    return validated(r.doc, fileName, r.warnings);
  }
  let r: ReturnType<typeof importLayered>;
  try {
    r = importLayered(bytes, { name });
  } catch (e) {
    throw new ImportProblem(`${fileName} could not be imported: ${(e as Error).message}`);
  }
  return validated(r.doc, fileName, r.warnings);
}
