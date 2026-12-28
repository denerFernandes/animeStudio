// Two friends meet at a bus stop: writes the cast and the scene. node make.mjs [1|2|3]
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { cartoonCharacter } from "@anime-studio/kit";

const version = Number(process.argv[2] ?? 1);
const sunset = version >= 2, bus = version >= 2, voices = version >= 3;

// --- Cast
const zoe = cartoonCharacter({ name: "Zoe", build: "teen", female: true, skin: "#f3c9a5", hair: "ponytail", hairColor: "#c8502f",
  top: "tee", topColor: "#ffc93c", bottom: "shorts", bottomColor: "#3a5fa8", shoes: "sneakers", shoeColor: "#f4f1ea", freckles: true,
  backpack: { shape: "pack", color: "#e0567a" } });
const leo = cartoonCharacter({ name: "Leo", build: "teen", tall: 1.12, skin: "#8a5a3c", hair: "afro", hairColor: "#221815", glasses: true,
  top: "jacket", topColor: "#f4f1ea", top2: "#2ea597", bottom: "pants", bottomColor: "#3b3656", shoes: "canvas", shoeColor: "#e0563f" });
writeFileSync("zoe.toon.json", JSON.stringify(zoe));
writeFileSync("leo.toon.json", JSON.stringify(leo));

// --- Set
const INK = "#26233f", FLOOR = 950;
const day = { top: "#8fd0f0", low: "#e4f5fb", cloud: "#ffffff", b: ["#f2a07f", "#f6d27a", "#9cc9e8", "#c9b4e6", "#a9d8a4", "#f3b6b6"], win: "#fdf6dc", tree: "#6fb56a", far: "#d9d4c8", road: "#6d7086", pave: "#e6dfd0", line: "#f4efe0" };
const dusk = { top: "#5a4a9c", low: "#ffb27a", cloud: "#ffd0b0", b: ["#b8627a", "#c98460", "#6d6aa8", "#8a62a0", "#6f8a86", "#b06a86"], win: "#ffe08a", tree: "#4d7a68", far: "#b89a9a", road: "#4c4868", pave: "#cfa99a", line: "#ffd9a8" };
const P = sunset ? dusk : day;
const S = `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`;
const cloud = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${P.cloud}" opacity="0.9"><ellipse rx="110" ry="36"/><ellipse cx="-56" cy="10" rx="66" ry="28"/><ellipse cx="20" cy="-22" rx="62" ry="34"/><ellipse cx="70" cy="10" rx="70" ry="26"/></g>`;
const house = (x, w, top, c) => {
  const cols = Math.floor(w / 95), rows = Math.floor((640 - top) / 120), gap = w / cols;
  let win = "";
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) win += `<rect x="${x + gap * (k + 0.5) - 22}" y="${top + 38 + r * 112}" width="44" height="60" rx="5" fill="${P.win}" stroke="${INK}" stroke-width="3"/>`;
  return `<rect x="${x}" y="${top}" width="${w}" height="${680 - top}" fill="${c}" ${S}/><rect x="${x - 10}" y="${top - 16}" width="${w + 20}" height="26" rx="5" fill="${c}" ${S}/>${win}`;
};
const tree = (x) => `<rect x="${x - 11}" y="560" width="22" height="126" fill="#7a5a48" ${S}/><path d="M${x - 78} 560 q-34 -66 24 -96 q10 -66 66 -52 q62 -6 60 60 q46 34 8 86 q-26 26 -72 14 q-52 20 -86 -12 Z" fill="${P.tree}" ${S}/>`;
const layers = [
  { id: "sky", z: -100, parallax: 0, art: `<defs><linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.top}"/><stop offset="0.65" stop-color="${P.low}"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#skyg)"/>${sunset ? `<circle cx="1420" cy="470" r="150" fill="#ffd27a" opacity="0.45"/><circle cx="1420" cy="470" r="96" fill="#ffe6a6"/>` : `<circle cx="1610" cy="170" r="74" fill="#ffe27a"/>`}` },
  { id: "clouds", z: -95, parallax: 0.2, art: cloud(300, 190, 1.2) + cloud(980, 120, 0.9) + cloud(1500, 260, 1.1) },
  { id: "city", z: -80, art: [[-420, 300, 330], [-110, 270, 250], [170, 330, 390], [510, 280, 210], [800, 340, 350], [1150, 280, 440], [1520, 300, 280], [1830, 320, 380], [2160, 260, 260]].map(([x, w, t], i) => house(x, w, t, P.b[i % 6])).join("") },
  { id: "street", z: -70, art: `<rect x="-500" y="680" width="2920" height="34" fill="${P.far}" ${S}/><rect x="-500" y="714" width="2920" height="160" fill="${P.road}" ${S}/>${Array.from({ length: 16 }, (_, i) => `<rect x="${-460 + i * 185}" y="788" width="96" height="9" rx="4" fill="${P.line}" opacity="0.8"/>`).join("")}${tree(60)}${tree(1120)}${tree(1980)}` },
  { id: "pavement", z: -30, art: `<rect x="-500" y="866" width="2920" height="400" fill="${P.pave}" ${S}/><rect x="-500" y="866" width="2920" height="18" fill="${P.far}" ${S}/>${Array.from({ length: 14 }, (_, i) => `<path d="M${-420 + i * 220} 884 l-70 260" stroke="${INK}" stroke-width="3" opacity="0.18"/>`).join("")}` },
  { id: "stop", z: -10, art: `<g ${S}><rect x="1508" y="430" width="18" height="510" fill="#5b6078"/><ellipse cx="1517" cy="942" rx="40" ry="10" fill="#4a4e63"/><rect x="1440" y="372" width="154" height="128" rx="18" fill="#e0563f"/><rect x="1462" y="404" width="110" height="56" rx="10" fill="#fff"/><path d="M1462 432 h110" /><circle cx="1484" cy="464" r="10" fill="${INK}"/><circle cx="1550" cy="464" r="10" fill="${INK}"/></g>` },
];

// --- Bus (a prop, its middle on the road)
const busArt = `<g ${S}><rect x="-560" y="-400" width="1120" height="360" rx="46" fill="#f2b632"/><rect x="-560" y="-150" width="1120" height="34" fill="#e0563f"/>
  ${[0, 1, 2, 3, 4].map((i) => `<rect x="${-360 + i * 172}" y="-350" width="146" height="140" rx="14" fill="#d8eef6"/>`).join("")}<rect x="-528" y="-350" width="140" height="280" rx="14" fill="#d8eef6"/><path d="M-458 -350 v280"/>
  <circle cx="-540" cy="-92" r="14" fill="#fff4c0"/><circle cx="-270" cy="-40" r="58" fill="#2c2a3c"/><circle cx="-270" cy="-40" r="24" fill="#c9ccd8"/><circle cx="330" cy="-40" r="58" fill="#2c2a3c"/><circle cx="330" cy="-40" r="24" fill="#c9ccd8"/></g>`;

// --- Script
const a = (at, actor, action, o = {}) => ({ at, actor, action, ...o });
const feel = (at, actor, value, duration = 0.25) => a(at, actor, "pose", { control: "emotion", value, duration });
const script = [
  a(0, "zoe", "play", { clip: "idle", loop: true, layer: -1 }), a(0, "leo", "play", { clip: "idle", loop: true, layer: -1 }),
  feel(0, "zoe", "happy", 0), feel(0, "leo", "calm", 0),
  // Leo waits; Zoe walks in and spots him.
  a(0.3, "zoe", "walkTo", { x: 700, duration: 2.7 }),
  feel(2.9, "zoe", "excited"), a(2.9, "zoe", "lookAt", { target: "leo" }),
  a(3.1, "zoe", "play", { clip: "wave", duration: 1.5 }),
  // He hears her and turns round.
  a(3.4, "leo", "fx", { type: "surprise" }), feel(3.4, "leo", "surprised", 0.15),
  a(3.7, "leo", "play", { clip: "turn" }), a(3.8, "leo", "face", { direction: "left" }), a(3.8, "leo", "lookAt", { target: "zoe" }),
  feel(4.3, "leo", "happy"), a(4.5, "leo", "play", { clip: "wave", duration: 1.4 }),
  ...(bus ? [
    // The bus pulls in behind them.
    a(6.9, "zoe", "lookAt", { target: "bus" }), a(7.0, "leo", "lookAt", { target: "bus" }), feel(6.9, "zoe", "surprised", 0.2), feel(7.0, "leo", "surprised", 0.2),
    feel(8.1, "zoe", "joy"), a(8.15, "zoe", "play", { clip: "jump" }), feel(8.3, "leo", "excited"), a(8.4, "leo", "play", { clip: "cheer", duration: 1.6 }), a(8.2, "zoe", "fx", { type: "sparkle" }),
  ] : [
    a(6.3, "zoe", "play", { clip: "laugh", duration: 2.2 }), feel(6.3, "zoe", "joy"), feel(6.7, "leo", "joy"), a(6.7, "leo", "play", { clip: "laugh", duration: 2 }),
    feel(8.8, "zoe", "happy"), feel(8.9, "leo", "happy"),
  ]),
  { at: 2.8, action: "camera", frame: ["zoe", "leo"], padding: 170, maxZoom: 1.22, blend: 1.4 },
  ...(bus ? [{ at: 6.4, action: "camera", x: 960, y: 540, zoom: 1, duration: 1.2 }] : []),
  ...(voices ? [
    a(3.05, "zoe", "say", { audio: "zoe", lipsync: "zoe" }), a(4.75, "leo", "say", { audio: "leo", lipsync: "leo" }),
  ] : []),
];
const scene = {
  format: "toon-scene", version: 1, width: 1920, height: 1080, fps: 30, duration: 10, background: P.low,
  characters: { zoe: "zoe.toon.json", leo: "leo.toon.json" },
  ...(voices ? { audio: { zoe: "zoe.wav", leo: "leo.wav" }, lipsync: { zoe: "zoe.cues.json", leo: "leo.cues.json" } } : {}),
  camera: { x: 960, y: 540, zoom: 1, bounds: [-400, 0, 2320, 1080] },
  ...(sunset ? { lighting: { ambient: { color: "#7a3f6a", opacity: 0.14 }, vignette: { color: "#2a1440", opacity: 0.25 } } } : {}),
  layers,
  actors: [{ id: "zoe", character: "zoe", x: -180, y: FLOOR, scale: 1.05, z: 1 }, { id: "leo", character: "leo", x: 1240, y: FLOOR, scale: 1.05, z: 0 }],
  props: bus ? [{ id: "bus", art: busArt, x: 2700, y: 862, z: -40 }] : [],
  tracks: bus ? { "props.bus.x": [[0, 2700], [6.1, 2700], [8.1, 960, "easeOut"]] } : {},
  script,
};
writeFileSync("bus-stop.scene.json", JSON.stringify(scene, null, 1));
