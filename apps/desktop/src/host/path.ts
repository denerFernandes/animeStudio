/**
 * "/"-separated path helpers shared by both hosts and the project model (paths never use "\\",
 * see `types.ts`). Pure string work: no file system access.
 */

/** Native separators to "/" (dialogs return Windows paths with "\\"). */
export const toSlash = (p: string): string => p.replace(/\\/g, "/");

/** Joins segments with "/", collapsing duplicate separators and resolving "." and "..". */
export function join(...parts: string[]): string {
  const raw = parts.filter((p) => p !== "").join("/");
  return normalize(raw);
}

/** Collapses "//", resolves "." and ".." (never above the root), drops a trailing "/". */
export function normalize(p: string): string {
  const s = toSlash(p);
  const absolute = s.startsWith("/");
  const drive = /^[A-Za-z]:/.exec(s)?.[0] ?? "";
  const body = drive ? s.slice(drive.length) : s;
  const out: string[] = [];
  for (const seg of body.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else if (!absolute && !drive) out.push("..");
      continue;
    }
    out.push(seg);
  }
  const joined = out.join("/");
  if (drive) return `${drive}/${joined}`;
  return absolute ? `/${joined}` : joined || ".";
}

/** The folder of a path ("/a/b/c.json" → "/a/b"). */
export function dirname(p: string): string {
  const s = normalize(p);
  const i = s.lastIndexOf("/");
  if (i < 0) return ".";
  if (i === 0) return "/";
  if (/^[A-Za-z]:$/.test(s.slice(0, i))) return s.slice(0, i + 1);
  return s.slice(0, i);
}

/** The last segment ("/a/b/c.json" → "c.json"). */
export function basename(p: string): string {
  const s = normalize(p);
  return s.slice(s.lastIndexOf("/") + 1);
}

/** A path relative to a folder ("/a/b", "/a/c/d.json" → "../c/d.json"). */
export function relative(fromDir: string, to: string): string {
  const a = normalize(fromDir).split("/").filter((s) => s && s !== ".");
  const b = normalize(to).split("/").filter((s) => s && s !== ".");
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/") || ".";
}

/** Whether `p` is `dir` or inside it. */
export function isInside(dir: string, p: string): boolean {
  const d = normalize(dir);
  const s = normalize(p);
  return s === d || s.startsWith(d.endsWith("/") ? d : `${d}/`);
}

/** A file name safe on every OS (no separators, reserved characters or trailing dots). */
export function safeFileName(name: string, fallback = "Untitled"): string {
  const s = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  return s || fallback;
}
