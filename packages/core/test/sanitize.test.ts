import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileRig, compileScene, evaluateScene, frameToSVG, type SceneDoc, sanitizeSvg, type ToonDoc } from "../src";

describe("sanitizeSvg", () => {
  it("removes script and foreignObject elements with their content", () => {
    expect(sanitizeSvg(`<g><script>alert(1)</script><circle r="2"/></g>`)).toBe(`<g><circle r="2"/></g>`);
    expect(sanitizeSvg(`<SCRIPT type="text/javascript">x()</SCRIPT><rect/>`)).toBe(`<rect/>`);
    expect(sanitizeSvg(`<svg:script>x()</svg:script><rect/>`)).toBe(`<rect/>`);
    expect(sanitizeSvg(`<script src="evil.js"/><rect/>`)).toBe(`<rect/>`);
    expect(sanitizeSvg(`<foreignObject width="9"><div onclick="x()">hi</div></foreignObject><rect/>`)).toBe(`<rect/>`);
    expect(sanitizeSvg(`<foreignObject><foreignObject></foreignObject><script>x()</script></foreignObject><rect/>`)).toBe(`<rect/>`);
    // An opening tag never closed, a stray closing tag, other embedding elements.
    expect(sanitizeSvg(`<rect/><script>`)).toBe(`<rect/>`);
    expect(sanitizeSvg(`<rect/></script>`)).toBe(`<rect/>`);
    expect(sanitizeSvg(`<iframe src="https://x.test"></iframe><embed src="x.swf"><rect/>`)).toBe(`<rect/>`);
  });

  it("removes event attributes, in any case and quoting", () => {
    expect(sanitizeSvg(`<g onload="x()" fill="red"><rect onClick='y()' width="2"/></g>`)).toBe(`<g fill="red"><rect width="2"/></g>`);
    expect(sanitizeSvg(`<rect onmouseover=x() width="2"/>`)).toBe(`<rect width="2"/>`);
    expect(sanitizeSvg(`<svg/onload=alert(1)>`)).toBe(`<svg/>`);
    // A ">" inside a quoted value does not end the tag.
    expect(sanitizeSvg(`<rect title="a>b" onclick="x()"/>`)).toBe(`<rect title="a>b"/>`);
  });

  it("keeps local and data:image links, removes javascript: and external ones", () => {
    expect(sanitizeSvg(`<use href="#arm"/><use xlink:href="#leg"/>`)).toBe(`<use href="#arm"/><use xlink:href="#leg"/>`);
    expect(sanitizeSvg(`<image href="data:image/png;base64,AAAA"/>`)).toBe(`<image href="data:image/png;base64,AAAA"/>`);
    expect(sanitizeSvg(`<a href="javascript:alert(1)"><text>hi</text></a>`)).toBe(`<a><text>hi</text></a>`);
    expect(sanitizeSvg(`<a xlink:href=" JaVaScRiPt:alert(1)">x</a>`)).toBe(`<a>x</a>`);
    expect(sanitizeSvg(`<a href="&#106;avascript:alert(1)">x</a>`)).toBe(`<a>x</a>`);
    expect(sanitizeSvg(`<a href="java&#x09;script:alert(1)">x</a>`)).toBe(`<a>x</a>`);
    expect(sanitizeSvg(`<image href="https://example.com/a.png" width="4"/>`)).toBe(`<image width="4"/>`);
    expect(sanitizeSvg(`<use href="other.svg#a"/>`)).toBe(`<use/>`);
    expect(sanitizeSvg(`<image href="data:text/html,<script>"/>`)).not.toContain("data:text");
  });

  it("removes animations that would set a link, and javascript: values anywhere", () => {
    expect(sanitizeSvg(`<a><set attributeName="href" to="javascript:alert(1)"/></a>`)).toBe(`<a><set attributeName="href"/></a>`);
    expect(sanitizeSvg(`<animate attributeName="xlink:href" values="https://x.test"/>`)).toBe(`<animate attributeName="xlink:href"/>`);
    expect(sanitizeSvg(`<animate attributeName="x" values="0;10" dur="1s"/>`)).toBe(`<animate attributeName="x" values="0;10" dur="1s"/>`);
    expect(sanitizeSvg(`<rect data-x="javascript:alert(1)" width="2"/>`)).toBe(`<rect width="2"/>`);
  });

  it("leaves legitimate drawing markup byte for byte", () => {
    const art =
      `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3f4"/></linearGradient>` +
      `<filter id="soft"><feGaussianBlur stdDeviation="2"/></filter><clipPath id="c"><rect width="10" height="10"/></clipPath>` +
      `<radialGradient id='r' href='#sky'/><style>.a { fill: #fff; } .b > .c { opacity: 0.5 }</style></defs>` +
      `<g clip-path="url(#c)" filter="url(#soft)"><rect   fill="url(#sky)"  width="10"/><use href="#c" xlink:href="#c"/></g>` +
      `<text x="2" y="4" font-family="Georgia, serif">Once upon a time &amp; online</text><!-- a comment --><path d="M0 0 L1 1" opacity=".5"/>` +
      `<metadata>x</metadata><linearGradient id="l"/>`;
    expect(sanitizeSvg(art)).toBe(art);
    expect(sanitizeSvg("")).toBe("");
  });

  it("changes nothing in the shipped characters and scenes (renders stay the same)", async () => {
    const kit = await import("../../kit/src");
    const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
    const docs: unknown[] = [
      read("examples/characters/pip.toon.json"),
      read("skills/animestudio-characters/examples/sprout.toon.json"),
      read("examples/scenes/hello.scene.json"),
      read("skills/animestudio-sets/examples/hillside.scene.json"),
      kit.cartoonCharacter({ name: "kid", build: "kid", skin: "#f6d3b5", hair: "ponytail", hairColor: "#5a3a22", top: "shirt", topColor: "#ffffff", pattern: "pinstripes", bottom: "bermuda", bottomColor: "#3a62b0", shoes: "sneakers", glasses: "sun", hat: "capBack", tie: "#a8202f" } as never, { style: "painted" }),
      kit.cartoonCharacter({ name: "nell", build: "elder", female: true, skin: "#f3d2bd", hair: "bun", hairColor: "#d9d6e0", top: "cardigan", topColor: "#9b6fc4", bottom: "longSkirt", bottomColor: "#5d4a7a", shoes: "dress", glasses: true, necklace: { kind: "pearls" } } as never),
    ];
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (v && typeof v === "object") for (const x of Object.values(v)) walk(x);
    };
    docs.forEach(walk);
    const markup = strings.filter((s) => s.includes("<"));
    expect(markup.length).toBeGreaterThan(100);
    expect(markup.filter((s) => sanitizeSvg(s) !== s)).toEqual([]);
  });

  it("is idempotent", () => {
    const dirty = `<g onload="x()"><script>y()</script><a href="javascript:z()"><use href="#a"/></a></g>`;
    const once = sanitizeSvg(dirty);
    expect(sanitizeSvg(once)).toBe(once);
  });
});

describe("sanitizeSvg where markup enters", () => {
  const toon: ToonDoc = {
    format: "toon",
    version: 1,
    name: "blob",
    palette: { skin: `#fc9"/><script>alert(0)</script><g x="` },
    defs: `<linearGradient id="g"/><script>alert(1)</script>`,
    art: { body: `<circle r="20" fill="palette(skin)" onclick="alert(2)"/>` },
    skeleton: [{ id: "root" }],
    parts: [
      { id: "body", type: "rigid", bone: "root", art: "body" },
      { id: "face", type: "switch", bone: "root", variants: { a: `<a href="javascript:alert(3)"><circle r="2"/></a>`, b: `<circle r="3"/>` }, default: "a" },
    ],
  } as ToonDoc;

  it("sanitizes a character's parts, variants, defs and palette values when the rig compiles", () => {
    const rig = compileRig(toon);
    const all = JSON.stringify(rig.parts) + rig.defs;
    expect(all).not.toMatch(/script|alert|onclick|javascript/);
    expect(all).toContain("linearGradient");
  });

  it("sanitizes layer, prop and fx markup of a scene", () => {
    const doc: SceneDoc = {
      format: "toon-scene",
      version: 1,
      width: 200,
      height: 200,
      fps: 10,
      duration: 1,
      characters: { blob: "blob.toon.json" },
      actors: [{ id: "b", character: "blob", x: 100, y: 150 }],
      layers: [{ id: "sky", art: `<rect width="200" height="200" fill="#9cf" onload="alert(4)"/><script>alert(5)</script>` }],
      props: [{ id: "ball", art: `<circle r="5"/><foreignObject><img src="x" onerror="alert(6)"/></foreignObject>`, back: `<image href="https://x.test/a.png"/>` }],
      script: [{ at: 0, action: "fx", type: "caption", text: "<script>alert(7)</script>", color: `red"><script>alert(8)</script><g x="` }],
    } as SceneDoc;
    const scene = compileScene(doc, { characters: { blob: toon } });
    expect(scene.layers[0].def.art).toBe(`<rect width="200" height="200" fill="#9cf"/>`);
    expect(scene.props[0].markup).toBe(`<circle r="5"/>`);
    expect(scene.props[0].def.back).toBe(`<image/>`);
    // The document itself is left as given.
    expect(doc.layers![0].art).toContain("onload");
    const svg = frameToSVG(evaluateScene(scene, 0.5));
    expect(svg).not.toMatch(/<script|onload|onerror|onclick|javascript:|x\.test/);
  });
});
