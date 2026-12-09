import type { Host } from "../host";
import { join } from "../host/path";
import { PROJECT_FOLDERS } from "./paths";
import { MANIFEST_FILE } from "./schema";

/**
 * The bundled sample project ("Puddle Park", built by `scripts/sample.ts` into `sample/`):
 * JSON documents bundled as text, audio as asset URLs fetched on demand.
 */

const texts = import.meta.glob("../../sample/puddle-park/**/*.json", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
const binaries = import.meta.glob("../../sample/puddle-park/**/*.{wav,mp3,ogg,png,svg}", { query: "?url", import: "default" }) as Record<string, () => Promise<string>>;

const PREFIX = "../../sample/puddle-park/";

export const SAMPLE_NAME = "Puddle Park";

/** The sample project's files by project-relative path. */
export async function sampleFiles(): Promise<Record<string, string | Uint8Array>> {
  const out: Record<string, string | Uint8Array> = {};
  for (const [path, load] of Object.entries(texts)) out[path.slice(PREFIX.length)] = await load();
  for (const [path, load] of Object.entries(binaries)) out[path.slice(PREFIX.length)] = new Uint8Array(await (await fetch(await load())).arrayBuffer());
  return out;
}

/** Writes the sample project into `dir` (which must not hold a project) and returns `dir`. */
export async function installSample(host: Host, dir: string): Promise<string> {
  if (await host.exists(join(dir, MANIFEST_FILE))) throw new Error(`${dir} already holds a project.`);
  for (const f of PROJECT_FOLDERS) await host.mkdir(join(dir, f));
  for (const [rel, data] of Object.entries(await sampleFiles())) {
    if (typeof data === "string") await host.writeText(join(dir, rel), data);
    else await host.writeBytes(join(dir, rel), data);
  }
  return dir;
}
