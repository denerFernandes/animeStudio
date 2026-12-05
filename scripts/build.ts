/**
 * Builds the publishable packages into `packages/<name>/dist` (ESM JavaScript, declarations, source
 * maps) for npm. In the workspace the packages are used from their TypeScript sources; the published
 * manifests point at `dist` through `publishConfig`.
 *
 *   pnpm build              # every package, in dependency order
 *   pnpm build core kit     # some of them
 *
 * The sources import each other without extensions (bundler resolution). Node's ESM loader needs
 * them, so after `tsc` every relative specifier in the output gets its `.js` (or `/index.js`).
 * The other packages are resolved to their built declarations (`paths`), so each package compiles
 * on its own and in order.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
/** Dependency order: each package after the ones it imports. */
export const PACKAGES = ["core", "rigid", "kit", "lipsync", "import-svg", "import-psd", "lottie", "react", "director", "remotion", "cli"];

const tsc = join(root, "node_modules", ".bin", "tsc");

function files(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
}

/** `./rig` → `./rig.js`, `./format` → `./format/index.js`, as the source tree has them. */
function withExtension(spec: string, fromSrc: string): string {
  if (/\.(js|json|mjs|cjs)$/.test(spec)) return spec;
  const base = resolve(fromSrc, spec);
  if (["ts", "tsx"].some((e) => existsSync(`${base}.${e}`))) return `${spec}.js`;
  if (["ts", "tsx"].some((e) => existsSync(join(base, `index.${e}`)))) return `${spec}/index.js`;
  throw new Error(`cannot resolve ${spec} from ${fromSrc}`);
}

function fixSpecifiers(pkgDir: string) {
  const src = join(pkgDir, "src"), dist = join(pkgDir, "dist");
  const re = /(\bfrom\s*["']|\bimport\s*\(\s*["']|\bimport\s+["']|\bexport\s+\*\s+from\s*["'])(\.{1,2}\/[^"']+)(["'])/g;
  for (const f of files(dist)) {
    if (!/\.(js|d\.ts)$/.test(f)) continue;
    const fromSrc = join(src, relative(dist, dirname(f)));
    const text = readFileSync(f, "utf8");
    const next = text.replace(re, (_, a: string, spec: string, b: string) => a + withExtension(spec, fromSrc) + b);
    if (next !== text) writeFileSync(f, next);
  }
}

function build(name: string) {
  const dir = join(root, "packages", name);
  rmSync(join(dir, "dist"), { recursive: true, force: true });
  const paths: Record<string, string[]> = { "@anime-studio/lipsync/node": ["../lipsync/dist/node.d.ts"] };
  for (const p of PACKAGES) if (p !== name) paths[`@anime-studio/${p}`] = [`../${p}/dist/index.d.ts`];
  const config = join(dir, "tsconfig.build.json");
  writeFileSync(config, JSON.stringify({
    extends: "../../tsconfig.base.json",
    compilerOptions: { rootDir: "src", outDir: "dist", noEmit: false, declaration: true, declarationMap: true, sourceMap: true, paths },
    include: ["src"],
  }, null, 2) + "\n");
  try {
    execFileSync(tsc, ["-p", config], { stdio: "inherit", cwd: dir });
  } finally {
    rmSync(config, { force: true });
  }
  fixSpecifiers(dir);
  // npm ships the package's own LICENSE file.
  copyFileSync(join(root, "LICENSE"), join(dir, "LICENSE"));
  // The CLI ships the agent skills (`toon skills install`), without rendered example output.
  if (name === "cli") {
    rmSync(join(dir, "skills"), { recursive: true, force: true });
    cpSync(join(root, "skills"), join(dir, "skills"), { recursive: true, filter: (src) => !/[\\/](out|node_modules)$/.test(src) });
  }
  console.log(`built @anime-studio/${name}`);
}

const picked = process.argv.slice(2);
for (const name of PACKAGES) if (!picked.length || picked.includes(name)) build(name);
