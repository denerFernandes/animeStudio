/**
 * A small built-in SVG sanitizer for markup that comes from documents (layer and prop `art`, a
 * character's parts and `defs`, imported drawings). frameToSVG output ends up in the DOM (the React
 * and Remotion packages inject it), so a document must not be able to run code or load anything
 * from outside it.
 *
 * It removes:
 * - `<script>`, `<foreignObject>` (HTML inside SVG), `<iframe>`, `<object>`, `<embed>`, `<meta>`,
 *   `<link>` and `<base>` elements, with their content;
 * - every `on*` event attribute (`onload`, `onclick`, …);
 * - `href` / `xlink:href` / `src` values that are not a local reference (`#id`) or an embedded
 *   image (`data:image/…`): `javascript:` URLs and external links or files;
 * - any attribute whose value is a `javascript:` / `vbscript:` URL, and the values of a `<set>` /
 *   `<animate>` that animates a link.
 *
 * Everything else is kept byte for byte: a tag is only rewritten when something is removed from
 * it, so filters, gradients, `clipPath`, `<use href="#…">`, text and styles draw as before.
 */

const BLOCKED = "script|foreignObject|iframe|object|embed|meta|link|base";
/** A blocked element with its content (`svg:script` too), case-insensitive. */
const BLOCKED_PAIR = new RegExp(`<((?:[\\w-]+:)?(?:${BLOCKED}))\\b(?:[^>"']|"[^"]*"|'[^']*')*?(?:\\/>|>[\\s\\S]*?<\\/\\1\\s*>)`, "gi");
/** A blocked tag left on its own (an opening tag never closed, a stray closing tag). */
const BLOCKED_TAG = new RegExp(`<\\/?(?:[\\w-]+:)?(?:${BLOCKED})\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi");
/** An element's opening (or self-closing) tag, quoted `>` included. */
const TAG = /<([A-Za-z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
/** One attribute in a tag, with the blanks before it. */
const ATTR = /(\s*)([^\s"'>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;
/** Attributes that may need a look (most tags have none of these). */
const SUSPECT = /(?:^|[\s/])on|href|src|script|&/i;

/** An attribute value as a browser reads it: unquoted, character references decoded, no blanks. */
function decoded(raw: string | undefined): string {
  if (raw === undefined) return "";
  const v = raw.startsWith('"') || raw.startsWith("'") ? raw.slice(1, -1) : raw;
  return v
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16) % 0x110000))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Number(d) % 0x110000))
    .replace(/&colon;/gi, ":")
    .replace(/&tab;|&newline;/gi, "")
    .replace(/[\u0000- \u007f-\u009f]+/g, "")
    .toLowerCase();
}

const isLink = (name: string) => /^(?:[\w-]+:)?(?:href|src)$/i.test(name);
const safeLink = (value: string) => value.startsWith("#") || value.startsWith("data:image/");
const scriptUrl = (value: string) => /(?:java|vb)script:/.test(value);

/** The tag with its unsafe attributes removed (the tag itself when nothing is removed). */
function cleanTag(tag: string, name: string, attrs: string): string {
  if (!SUSPECT.test(attrs)) return tag;
  const animatesLink =
    /^(?:[\w-]+:)?(?:set|animate)$/i.test(name) && [...attrs.matchAll(ATTR)].some((m) => m[2].toLowerCase() === "attributename" && isLink(decoded(m[3])));
  let removed = false;
  const kept = attrs.replace(ATTR, (whole, _blank: string, attr: string, raw: string | undefined) => {
    const value = decoded(raw);
    const drop =
      /^on/i.test(attr) ||
      (isLink(attr) && !safeLink(value)) ||
      scriptUrl(value) ||
      (animatesLink && /^(?:to|from|by|values)$/i.test(attr));
    if (drop) removed = true;
    return drop ? "" : whole;
  });
  return removed ? `<${name}${kept}>` : tag;
}

/**
 * Strips script, event handlers and external or `javascript:` links from SVG markup, keeping
 * everything else unchanged (see the module notes). Idempotent; plain markup comes back as is.
 */
export function sanitizeSvg(markup: string): string {
  if (!markup) return markup;
  let out = markup;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = out.replace(BLOCKED_PAIR, "");
  }
  out = out.replace(BLOCKED_TAG, "");
  return out.replace(TAG, (tag, name: string, attrs: string) => cleanTag(tag, name, attrs));
}
