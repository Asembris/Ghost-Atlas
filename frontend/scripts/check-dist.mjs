import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { verifyNotices } from "./notices.mjs";

// Only the entry HTML, hashed application bundles, the reviewed map layer, the lazily
// loaded opening, four self-hosted fonts and verified notices belong in this site.
const KiB = 1024;
const budgets = { core: 150 * KiB, opening: 160 * KiB, fonts: 140 * KiB };
const fonts = [
  "instrument-serif-latin-400-normal",
  "instrument-serif-latin-400-italic",
  "inter-tight-latin-wght-normal",
  "jetbrains-mono-latin-wght-normal",
];
const files = readdirSync("dist", { recursive: true, withFileTypes: true });
if (files.filter((file) => file.isFile()).length !== 10) throw new Error("Unexpected file count");
const html = readFileSync("dist/index.html", "utf8");
let core = 0;
let opening = 0;
let fontBytes = 0;
let maps = 0;
let scenes = 0;
const seenFonts = new Set();
for (const file of files) {
  const path = join(file.parentPath, file.name).replaceAll("\\", "/");
  if (path === "dist/assets" && file.isDirectory()) continue;
  if (path === "dist/THIRD_PARTY_NOTICES.txt" && file.isFile()) {
    verifyNotices();
    continue;
  }
  if (file.isFile() && /^dist\/assets\/airports-[\w-]{8}\.bin$/.test(path)) {
    const points = readFileSync(path);
    if (
      points.length > 600 * KiB ||
      createHash("sha256").update(points).digest("hex") !==
        "27451d2902ebdfb9c13cba6aff1634f10e42420df94b98066b0f9682437f687f"
    )
      throw new Error("Unverified map asset");
    console.log("Map bytes", points.length, "gzip", gzipSync(points).length);
    maps++;
    continue;
  }
  const font = /^dist\/assets\/([a-z0-9-]+?)-[\w-]{8}\.woff2$/.exec(path);
  if (file.isFile() && font) {
    const [, name] = font;
    if (!name || !fonts.includes(name) || seenFonts.has(name)) throw new Error("Unexpected font");
    seenFonts.add(name);
    fontBytes += readFileSync(path).length;
    continue;
  }
  if (
    !file.isFile() ||
    !/^dist\/(index\.html|assets\/(index-[\w-]{8}\.(js|css)|scene-[\w-]{8}\.js))$/.test(path)
  )
    throw new Error("Unexpected output path");
  const body = readFileSync(path, "utf8");
  if (
    /\.sentry\.io|\.private[\\/]|sntry\w*_|nvapi-|gen_ai\.conversation|trace_id|span_id|NVIDIA_API_KEY|SENTRY_DSN|sourceMappingURL|[a-z]:[\\/]users[\\/]|https?:\/\/(?!www\.w3\.org\/|react\.dev\/errors\/)/i.test(
      body,
    )
  )
    throw new Error("Unexpected private, remote or debug data");
  const size = gzipSync(body).length;
  if (/^dist\/assets\/scene-[\w-]+\.js$/.test(path)) {
    // The opening must stay out of the initial HTML and never be required by the evidence.
    if (html.includes(file.name)) throw new Error("Cinematic chunk must load lazily");
    opening += size;
    scenes++;
    continue;
  }
  if (/WebGLRenderer|ShaderMaterial/.test(body)) throw new Error("Three.js leaked into core");
  core += size;
}
for (const type of ["js", "css"]) {
  if (
    !files.some((file) => file.name.endsWith(`.${type}`) && html.includes(`/assets/${file.name}`))
  )
    throw new Error("Missing built asset");
}
if (maps !== 1) throw new Error("Expected exactly one verified map layer");
if (scenes !== 1) throw new Error("Expected exactly one lazy cinematic chunk");
if (seenFonts.size !== fonts.length) throw new Error("Expected the four reviewed fonts");
if (core > budgets.core) throw new Error("Initial static bundle exceeds 150 KiB gzip");
if (opening > budgets.opening) throw new Error("Cinematic chunk exceeds 160 KiB gzip");
if (fontBytes > budgets.fonts) throw new Error("Fonts exceed 140 KiB");
console.log("Static output verified,", core, "bytes gzip core");
console.log("Lazy cinematic opening,", opening, "bytes gzip");
console.log("Self-hosted fonts,", fontBytes, "bytes woff2");
