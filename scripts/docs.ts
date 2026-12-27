/**
 * Builds the documentation site into `site/` (git-ignored): the API reference of every published
 * package (TypeDoc, entry points as published, each package's README as its module page), the
 * hand-written guides, the agent skills and a gallery of the runnable examples.
 *
 *   pnpm run docs              # build site/
 *   pnpm run docs --check      # convert and validate only (no HTML): what CI runs
 *
 * TypeDoc renders markdown documents itself (`projectDocuments`), so the whole site is one tool.
 * The documents are staged first in `node_modules/.cache/animestudio-docs/`, at their repo paths, so
 * relative links between them keep working; links to files that are not pages of the site (example
 * sources, videos, directories) are rewritten to their place on GitHub, images are copied along.
 *
 * TypeDoc uses the TypeScript compiler API, which TypeScript 7 (the repo's compiler) no longer
 * ships; TypeDoc gets TypeScript 6 (`typescript-for-typedoc`) through a module resolve hook.
 * Any TypeDoc warning (a broken link, a type used by the API but not exported) fails the build.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join, posix, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const stage = join(root, "node_modules", ".cache", "animestudio-docs");
const out = join(root, "site");
const check = process.argv.includes("--check");

const REPO = "https://github.com/denerFernandes/animeStudio";
const BRANCH = "master";
const PAGES = "https://denerfernandes.github.io/animeStudio/";

/**
 * Internal helper types that exported signatures mention, per package. Exporting them is the better
 * fix; until then they are listed here, so that any NEW unexported type still fails the build.
 */
const NOT_EXPORTED: Record<string, string[]> = {
  core: ["RigDeformerBase", "RigPartBase", "PlacementProp", "Placement", "Segment", "Rig3dDocLike"],
  kit: ["P", "Doc"],
  director: ["CheckOptions"],
  react: ["Run"],
  lottie: ["XmlNode"],
};

/** The published packages, in the order of the README's table. */
const PACKAGES = ["core", "kit", "director", "react", "remotion", "rigid", "lipsync", "import-svg", "import-psd", "lottie", "cli"];

interface Page {
  /** Repo-relative path of the markdown source. */
  src: string;
  title: string;
  group: string;
  /** Child pages (repo-relative), shown under this one. */
  children?: string[];
  /** Text placed before the document (after the front matter). */
  lead?: string;
}

const skillDirs = readdirSync(join(root, "skills"))
  .filter((d) => existsSync(join(root, "skills", d, "SKILL.md")))
  .sort((a, b) => (a === "animestudio" ? -1 : b === "animestudio" ? 1 : a.localeCompare(b)));

function frontMatter(md: string): { data: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(md);
  if (!m) return { data: {}, body: md };
  const data: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return { data, body: md.slice(m[0].length) };
}

function firstHeading(md: string): string | undefined {
  return /^# (.+)$/m.exec(md)?.[1].replace(/`/g, "").trim();
}

const pages: Page[] = [
  { src: "docs/FEATURES.md", title: "Features", group: "Guides" },
  { src: "docs/FORMAT.md", title: "Format specification", group: "Guides" },
  { src: "docs/API.md", title: "API overview", group: "Guides" },
  { src: "docs/AI_GUIDE.md", title: "Authoring guide for AI agents", group: "Guides" },
  { src: "docs/CLI.md", title: "Command line and rendering", group: "Guides" },
  { src: "docs/DIRECTOR.md", title: "Director: staging whole episodes", group: "Guides" },
  { src: "docs/EDITOR.md", title: "Editor guide", group: "Guides" },
  { src: "gallery.md", title: "Gallery", group: "Guides" },
  ...skillDirs.map((d): Page => {
    const src = `skills/${d}/SKILL.md`;
    const { data, body } = frontMatter(readFileSync(join(root, src), "utf8"));
    const refsDir = join(root, "skills", d, "references");
    const children = existsSync(refsDir)
      ? readdirSync(refsDir).filter((f) => f.endsWith(".md")).sort().map((f) => `skills/${d}/references/${f}`)
      : [];
    return {
      src,
      title: data.name ?? d,
      group: "Guides for AI agents",
      children,
      lead: data.description ? `> **Skill \`${data.name ?? d}\`** — ${data.description}\n\n` : undefined,
    };
  }),
  { src: "CONTRIBUTING.md", title: "Contributing", group: "Project" },
  { src: "CHANGELOG.md", title: "Changelog", group: "Project" },
];

/** Every markdown file that becomes a page (the README is the home page). */
const pageFiles = new Set<string>(["README.md", ...pages.flatMap((p) => [p.src, ...(p.children ?? [])])]);
const IMAGE = /\.(png|jpe?g|gif|svg|webp)$/i;

/** Rewrites one relative link target found in `from` (repo-relative path of the document). */
function rewriteTarget(target: string, from: string, images: Set<string>): string {
  // A GitHub link to a file that is a page of the site (the package READMEs use those) → the page.
  const onGitHub = `${REPO}/blob/${BRANCH}/`;
  if (target.startsWith(onGitHub)) {
    const [path, hash] = target.slice(onGitHub.length).split("#", 2) as [string, string | undefined];
    if (path !== "README.md" && pageFiles.has(path)) return posix.relative(posix.dirname(from), path) + (hash === undefined ? "" : `#${hash}`);
    return target;
  }
  if (/^([a-z][a-z0-9+.-]*:|#|\/\/|\{)/i.test(target)) return target;
  const [path, hash] = target.split("#", 2) as [string, string | undefined];
  const suffix = hash === undefined ? "" : `#${hash}`;
  if (!path) return target;
  const repoPath = posix.normalize(posix.join(posix.dirname(from), decodeURI(path))).replace(/\/$/, "");
  if (repoPath.startsWith("..")) return target;
  if (pageFiles.has(repoPath)) return target;
  const abs = join(root, repoPath);
  if (!existsSync(abs)) {
    throw new Error(`${from}: link to a missing file: ${target}`);
  }
  if (IMAGE.test(repoPath) && statSync(abs).size < 2_000_000) {
    images.add(repoPath);
    return target;
  }
  const kind = statSync(abs).isDirectory() ? "tree" : "blob";
  return `${REPO}/${kind}/${BRANCH}/${repoPath}${suffix}`;
}

/** Rewrites the relative links of a markdown document (outside fenced code). */
function rewriteLinks(md: string, from: string, images: Set<string>): string {
  const parts = md.split(/(^```[\s\S]*?^```)/m);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part; // fenced code
      return part
        // Code in a heading as HTML: TypeDoc leaves markdown code spans out of the page's outline.
        .replace(/^(#{1,6} .*)$/gm, (h: string) => h.replace(/`([^`]+)`/g, "<code>$1</code>"))
        // A link to a package's directory → that package's page of the API reference.
        .replace(/\[([^[\]]+)\]\(([^)\s]*packages\/([\w-]+))\/?\)/g, (m, text: string, t: string, name: string) => {
          const repoPath = posix.normalize(posix.join(posix.dirname(from), t));
          if (repoPath !== `packages/${name}` || !PACKAGES.includes(name)) return m;
          return `{@link "@anime-studio/${name}" | ${text}}`;
        })
        .replace(/(\]\()(<[^>]+>|[^)\s]+)((?:\s+"[^"]*")?\))/g, (_m, a: string, t: string, b: string) => {
          const bare = t.startsWith("<") ? t.slice(1, -1) : t;
          return a + rewriteTarget(bare, from, images) + b;
        })
        .replace(/^(\[[^\]]+\]:\s+)(\S+)/gm, (_m, a: string, t: string) => a + rewriteTarget(t, from, images))
        .replace(/\b(src|href)="([^"]+)"/g, (_m, attr: string, t: string) => `${attr}="${rewriteTarget(t, from, images)}"`);
    })
    .join("");
}

function yamlString(s: string): string {
  return JSON.stringify(s);
}

function stageDocument(src: string, content: string, images: Set<string>, page?: Page): void {
  let md = page ? frontMatter(content).body : content;
  md = rewriteLinks(md, src, images);
  if (page) {
    const fm = [`title: ${yamlString(page.title)}`, `group: ${yamlString(page.group)}`];
    if (page.children?.length) {
      fm.push("children:");
      for (const c of page.children) fm.push(`  - ${posix.relative(posix.dirname(src), c)}`);
    }
    md = `---\n${fm.join("\n")}\n---\n\n${page.lead ?? ""}${md}`;
  }
  const dest = join(stage, src);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, md);
}

// ---------------------------------------------------------------------------------------------
// The gallery: the example videos and scripts, described by their own leading comments.

interface Example {
  path: string;
  title: string;
  poster?: string;
  video?: string;
  watch?: string;
  /** A description, when the script's leading comment is about how it works rather than what it shows. */
  text?: string;
}

const EXAMPLES: { section: string; intro: string; items: Example[] }[] = [
  {
    section: "Videos made with animeStudio",
    intro: "Each video is rendered from a script in this repository: the scripts are the examples.",
    items: [
      {
        path: "examples/story-0.5/build.ts",
        title: "Out of Line (0.5), a short film",
        poster: "examples/story-0.5/poster.jpg",
        video: "examples/story-0.5/animestudio-story.mp4",
        watch: "https://youtu.be/uuXYDwaCGdM",
        text: "A 3-minute short film: a doodle girl chases her dog through the worlds of the engine, and every world redraws her in its own style. Every shot is a scene JSON written by the script; the voices, score and effects come from ElevenLabs.",
      },
      {
        path: "examples/promo-0.4/build.ts",
        title: "Promo (0.4)",
        poster: "examples/promo-0.4/poster.jpg",
        video: "examples/promo-0.4/animestudio-promo-0.4.mp4",
        watch: "https://youtu.be/u-Oc9embCUc",
        text: "A 53-second trailer cut on the music's beats: an anime clash, faces and chibi, walks and falls, lip sync, physics, the effects library, a creature parade, deformers, compositing and the tools.",
      },
      {
        path: "examples/promo/render.ts",
        title: "Feature promo (0.2)",
        poster: "examples/promo/poster.jpg",
        video: "examples/promo/animestudio-promo.mp4",
        watch: "https://www.youtube.com/watch?v=Drc0mmkj6pA",
        text: "A 30-second tour of the features. The cast, the sets, the sound mix and every shot are code.",
      },
      {
        path: "examples/whats-new-0.4/build.ts",
        title: "What's new in 0.4",
        poster: "examples/whats-new-0.4/poster.jpg",
        video: "examples/whats-new-0.4/whats-new.mp4",
        text: "The anime toolkit (anime characters, afterimages, impact frames, twos, scrolling sets), particles and an effects library, animals and creatures with their own gaits, deformers, compositing and the new tools, in 40 seconds.",
      },
      {
        path: "examples/whats-new-0.3/build.ts",
        title: "What's new in 0.3",
        poster: "examples/whats-new-0.3/poster.jpg",
        video: "examples/whats-new-0.3/whats-new.mp4",
        text: "One shot per change of the release: video export without a browser, music that ducks under speech, effects in the right place, faster frames. Rendered with `toon video`.",
      },
      {
        path: "examples/whats-new/render.ts",
        title: "What's new in 0.2",
        poster: "examples/whats-new/poster.jpg",
        video: "examples/whats-new/whats-new.mp4",
        text: "The 0.2 release in 26 seconds: the modern TV-cartoon look, longer walks that turn round, arms that clear the head, cartoon runs and knock-downs.",
      },
    ],
  },
  {
    section: "Feature demos",
    intro: "Scripts that write documents and render them: run them from the repo root after `pnpm install`.",
    items: [
      {
        path: "examples/anime-0.4/build.ts",
        title: "The anime toolkit",
        text: "One short scene per anime feature, with the promo's cast: afterimages behind a dash, a silhouette impact frame, keyed timing (twos, ones, threes), a run cycle over scrolling backgrounds, compositing (clips, insets, glow, blur, multiply), squash, stretch and smears on demand.",
      },
      {
        path: "examples/build.ts",
        title: "Example assets",
        text: "Builds the example character Pip — a little frog in a yellow raincoat, flat cut-out parts authored in code (`examples/characters/pip.ts`) — the text-to-speech dialogue with its lip-sync cues, and `hello.scene.json`. Same as `pnpm examples`.",
      },
    ],
  },
  {
    section: "Skill examples",
    intro: "The worked examples of the [agent skills](skills/animestudio/SKILL.md): each one is small, runs on its own and renders a contact sheet to look at.",
    items: [
      { path: "skills/animestudio/examples/first-frame.ts", title: "First frame" },
      { path: "skills/animestudio/examples/render-video.ts", title: "Render a video" },
      { path: "skills/animestudio-characters/examples/cast.ts", title: "A cast from looks" },
      { path: "skills/animestudio-characters/examples/human.ts", title: "An anime human" },
      { path: "skills/animestudio-characters/examples/turnaround.ts", title: "Turnaround sheets" },
      { path: "skills/animestudio-characters/examples/sprout.ts", title: "A hand-written rig" },
      { path: "skills/animestudio-characters/examples/import-svg.ts", title: "An SVG drawing → a character" },
      { path: "skills/animestudio-animation/examples/walk-wave-run.ts", title: "Walk, wave, run" },
      { path: "skills/animestudio-animation/examples/gestures.ts", title: "Gesture catalogue" },
      { path: "skills/animestudio-animation/examples/hold.ts", title: "Holding and carrying props" },
      { path: "skills/animestudio-animation/examples/knockdown.ts", title: "Falls and knock-downs" },
      { path: "skills/animestudio-sets/examples/sets.ts", title: "Sets, props and light" },
      { path: "skills/animestudio-sets/examples/render-scene.ts", title: "Render a scene document" },
      { path: "skills/animestudio-script/examples/short.ts", title: "A short from a script" },
      { path: "skills/animestudio-script/examples/director.ts", title: "An episode staged by the director" },
    ],
  },
];

/** The first paragraph of a script's leading block comment, as one line, and the command that runs it. */
function describe(path: string, title: string): { text: string; run: string } {
  const src = readFileSync(join(root, path), "utf8");
  const m = /^\s*\/\*\*([\s\S]*?)\*\//.exec(src);
  const lines = (m?.[1] ?? "").split("\n").map((l) => l.replace(/^\s*\* ?/, ""));
  const para: string[] = [];
  for (const l of lines) {
    if (!l.trim()) {
      if (para.length) break;
      continue;
    }
    if (/^\s{2,}/.test(l) || /^\s*-/.test(l)) break; // a command or a list: the paragraph is over
    para.push(l.trim());
  }
  let text = para.join(" ").replace(/:$/, ".");
  if (/^Run from the repo root/i.test(text)) text = "";
  if (text.toLowerCase().startsWith(`${title.toLowerCase()}:`)) text = text.slice(title.length + 1).trim();
  text = text.charAt(0).toUpperCase() + text.slice(1);
  // The usage line the script documents for itself (from the repo root), else the plain run.
  const line = src.split("\n").find((l) => l.includes(`npx tsx ${path}`));
  const run = line ? line.slice(line.indexOf("npx tsx")).split(/ {2}|\(/)[0].trim() : `npx tsx ${path}`;
  return { text, run };
}

/** Inline markdown code → HTML (inside the HTML cards, markdown is not rendered). */
const codeToHtml = (s: string) => s.replace(/`([^`]+)`/g, "<code>$1</code>");

function gallery(images: Set<string>): string {
  const blob = (p: string) => `${REPO}/blob/${BRANCH}/${p}`;
  const out: string[] = [
    "# Gallery",
    "",
    "Runnable examples from the repository, with what they show and how to run them. Every frame is",
    "drawn by the engine from JSON documents (`pose = f(document, time)`), so the same script renders the",
    "same video on any machine.",
    "",
  ];
  for (const s of EXAMPLES) {
    out.push(`## ${s.section}`, "", s.intro, "");
    const cards = s.items.some((e) => e.poster);
    if (cards) out.push('<div class="as-gallery">', "");
    for (const e of s.items) {
      const described = describe(e.path, e.title);
      const text = e.text ?? described.text;
      const run = described.run;
      if (e.poster) {
        images.add(e.poster);
        const href = e.watch ?? blob(e.video ?? e.path);
        if (e.video) {
          videos.add(e.video);
          posters.add(e.poster);
        }
        // A video plays in the page: its file is copied to site/videos/ after rendering, and the
        // `https://as-video.invalid/…` placeholder (left alone by the link rewriting) becomes its relative URL.
        const media = e.video
          ? `<video controls preload="none" playsinline poster="https://as-video.invalid/${e.poster}" width="480"><source src="https://as-video.invalid/${e.video}" type="video/mp4">` +
            `<a href="${href}"><img src="${e.poster}" alt="${e.title} — poster" width="480"></a></video>`
          : `<a href="${href}"><img src="${e.poster}" alt="${e.title} — poster" width="480"></a>`;
        out.push(
          '<figure class="as-card">',
          media,
          `<figcaption><strong>${e.title}</strong><br>${codeToHtml(text)}<br>`,
          `<a href="${blob(e.path)}">source</a>${e.video ? ` · <a href="${blob(e.video)}">mp4</a>` : ""}${e.watch ? ` · <a href="${e.watch}">watch on YouTube</a>` : ""}`,
          "</figcaption>",
          "</figure>",
          "",
        );
      } else {
        out.push(`### ${e.title}`, "", text ? `${text}` : "", "", "```bash", run, "```", "", `[Source on GitHub](${blob(e.path)})`, "");
      }
    }
    if (cards) out.push("</div>", "");
  }
  out.push(
    "## More",
    "",
    `The JSON documents the examples are made of are described in the [format specification](docs/FORMAT.md);`,
    `the example scenes live in [examples/scenes](${REPO}/tree/${BRANCH}/examples/scenes) and validate with`,
    "`toon validate`. Pull requests that add an example are welcome — see [Contributing](CONTRIBUTING.md).",
    "",
  );
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Staging.

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const images = new Set<string>();
/** Example videos played in the gallery (repo paths), copied to site/videos/. */
const videos = new Set<string>();
/** Their posters, copied along. */
const posters = new Set<string>();

const readme = readFileSync(join(root, "README.md"), "utf8");
// The page already carries the project name as its title: drop the README's own.
// On the site the README's video posters (a poster linking to a release) become players.
// A poster that links to a YouTube video becomes YouTube's own player (privacy-enhanced embed).
const youtube = readme.replace(/<a href="https:\/\/(?:youtu\.be\/|www\.youtube\.com\/watch\?v=)([\w-]{11})">\s*<img src="[^"]*" alt="([^"]*)"[^>]*>\s*<\/a>/g, (_m, id: string, alt: string) =>
  `<iframe class="as-youtube" src="https://www.youtube-nocookie.com/embed/${id}" title="${alt}" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe>`,
);
const playable = youtube.replace(/<a href="[^"]*">\s*<img src="(examples\/[^"]+)\/poster\.jpg" alt="([^"]*)"[^>]*>\s*<\/a>/g, (m, dir: string, alt: string) => {
  const video = ["whats-new.mp4", "animestudio-promo-0.4.mp4", "animestudio-promo.mp4", "animestudio-desktop.mp4"].map((f) => `${dir}/${f}`).find((v) => existsSync(join(root, v)));
  if (!video) return m;
  videos.add(video);
  posters.add(`${dir}/poster.jpg`);
  return `<video controls preload="none" playsinline poster="https://as-video.invalid/${dir}/poster.jpg" width="720" title="${alt}"><source src="https://as-video.invalid/${video}" type="video/mp4"></video>`;
});
stageDocument("README.md", playable.replace(/^(# animeStudio|<h1 align="center">[\s\S]*?<\/h1>)\n+/, ""), images);
for (const p of pages) {
  const content = p.src === "gallery.md" ? gallery(images) : readFileSync(join(root, p.src), "utf8");
  stageDocument(p.src, content, images, p);
  for (const c of p.children ?? []) {
    const md = readFileSync(join(root, c), "utf8");
    stageDocument(c, md, images, { src: c, title: firstHeading(md) ?? posix.basename(c, ".md"), group: p.group });
  }
}
for (const img of images) {
  mkdirSync(dirname(join(stage, img)), { recursive: true });
  copyFileSync(join(root, img), join(stage, img));
}

/** One staged directory per package: its manifest, README and a TypeDoc config with the published entry points. */
for (const name of PACKAGES) {
  const dir = join(root, "packages", name);
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const exportsMap: Record<string, string> = manifest.exports;
  const entries = Object.values(exportsMap).map((e) => join(dir, e));
  const sdir = join(stage, "packages", name);
  mkdirSync(sdir, { recursive: true });
  writeFileSync(join(sdir, "package.json"), JSON.stringify({ name: manifest.name, version: manifest.version }, null, 2));
  // The module page is titled with the package name already: drop the README's own heading.
  stageDocument(`packages/${name}/README.md`, readFileSync(join(dir, "README.md"), "utf8").replace(/^# .+\n+/, ""), images);
  writeFileSync(
    join(sdir, "tsconfig.json"),
    JSON.stringify({ extends: join(root, "tsconfig.base.json"), compilerOptions: { noEmit: true, rootDir: root }, files: entries }, null, 2),
  );
  writeFileSync(
    join(sdir, "typedoc.json"),
    JSON.stringify({ entryPoints: entries, tsconfig: "./tsconfig.json", readme: "./README.md", intentionallyNotExported: NOT_EXPORTED[name] ?? [] }, null, 2),
  );
}

// ---------------------------------------------------------------------------------------------
// TypeDoc, on TypeScript 6.

const ts6 = pathToFileURL(join(root, "node_modules", "typescript-for-typedoc", "lib", "typescript.js")).href;
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export async function resolve(s, c, next) { return s === "typescript" && c.parentURL && c.parentURL.includes("/typedoc/") ? { url: ${JSON.stringify(ts6)}, format: "commonjs", shortCircuit: true } : next(s, c); }`,
    ),
);
const td = await import("typedoc");

const app = await td.Application.bootstrapWithPlugins(
  {
    name: "animeStudio",
    entryPointStrategy: "packages",
    entryPoints: PACKAGES.map((n) => join(stage, "packages", n)),
    readme: join(stage, "README.md"),
    projectDocuments: pages.map((p) => join(stage, p.src)),
    out,
    tsconfig: join(stage, "packages", "core", "tsconfig.json"),
    includeVersion: false,
    // In the packages mode each package is converted with its own options: these apply to all.
    packageOptions: {
      excludePrivate: true,
      excludeInternal: true,
      excludeExternals: true,
      // Links to the sources on master, without asking git (CI checkouts are shallow).
      disableGit: true,
      sourceLinkTemplate: `${REPO}/blob/${BRANCH}/{path}#L{line}`,
      basePath: root,
      displayBasePath: root,
    },
    hostedBaseUrl: PAGES,
    githubPages: true,
    customCss: join(root, "scripts", "docs.css"),
    navigationLinks: { GitHub: REPO, npm: "https://www.npmjs.com/org/anime-studio" },
    navigation: { includeCategories: false, includeGroups: true, includeFolders: false },
    groupOrder: ["Guides", "Guides for AI agents", "Project", "Modules", "*"],
    sort: ["kind", "instance-first", "alphabetical-ignoring-documents"],
    searchInComments: true,
    searchInDocuments: true,
    validation: { notExported: true, invalidLink: true, rewrittenLink: true, notDocumented: false, unusedMergeModuleWith: true },
    treatWarningsAsErrors: true,
    logLevel: "Warn",
  },
  [new td.TSConfigReader(), new td.TypeDocReader()],
);

const project = await app.convert();
if (!project) {
  console.error("docs: TypeDoc could not convert the packages");
  process.exit(1);
}
app.validate(project);
if (app.logger.hasErrors() || app.logger.hasWarnings()) {
  console.error("docs: TypeDoc reported problems (above)");
  process.exit(1);
}
if (check) {
  console.log(`docs: ${PACKAGES.length} packages and ${pageFiles.size} pages convert and validate cleanly`);
} else {
  await app.generateDocs(project, out);
  if (app.logger.hasErrors() || app.logger.hasWarnings()) process.exit(1);
  // The gallery's videos and their posters: copy each file to site/videos/<its repo path> and point
  // the players at it.
  for (const v of [...videos, ...posters]) {
    mkdirSync(dirname(join(out, "videos", v)), { recursive: true });
    copyFileSync(join(root, v), join(out, "videos", v));
  }
  for (const file of [join(out, "index.html"), ...readdirSync(join(out, "documents")).map((f) => join(out, "documents", f))]) {
    const html = readFileSync(file, "utf8");
    if (html.includes("https://as-video.invalid/")) writeFileSync(file, html.replace(/https:\/\/as-video\.invalid\/([^"]+)/g, (_m, v: string) => (file.endsWith("index.html") && !file.includes("documents") ? `videos/${v}` : `../videos/${v}`)));
  }
  console.log(`docs: site written to ${relative(process.cwd(), out) || "."}/ (open site/index.html)`);
}
