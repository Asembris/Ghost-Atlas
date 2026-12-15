import assert from "node:assert/strict";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const name = "THIRD_PARTY_NOTICES.txt";
const reviewed = new URL(`../../${name}`, import.meta.url);

function license(pkg, file = "LICENSE") {
  return readFileSync(new URL(`../node_modules/${pkg}/${file}`, import.meta.url), "utf8")
    .replaceAll("\r\n", "\n")
    .trim();
}

function notices() {
  const react = license("react");
  for (const pkg of ["react-dom", "scheduler"]) assert.equal(license(pkg), react);

  const fonts = [
    "@fontsource/instrument-serif",
    "@fontsource-variable/inter-tight",
    "@fontsource-variable/jetbrains-mono",
  ].map((pkg) => license(pkg).split("\n"));
  const ofl = fonts[0].slice(1).join("\n").trim();
  for (const font of fonts) assert.equal(font.slice(1).join("\n").trim(), ofl);

  const vite = license("vite", "LICENSE.md").split("# Licenses of bundled dependencies")[0].trim();
  assert.ok(vite.includes("Permission is hereby granted"));
  const sections = [
    "Ghost Atlas | Third-party notices",
    "React, React DOM and Scheduler",
    react,
    "Three.js",
    license("three"),
    "Valibot",
    license("valibot", "LICENSE.md"),
    "Vite runtime helpers",
    vite,
    "Instrument Serif, Inter Tight and JetBrains Mono (site and README subsets)",
    fonts.map(([copyright]) => copyright).join("\n"),
    ofl,
  ];
  return `${sections.join("\n\n")}\n`;
}

export function verifyNotices() {
  const approved = readFileSync(reviewed);
  assert.ok(
    readFileSync(`dist/${name}`).equals(approved) && approved.toString("utf8") === notices(),
    "Review dependency licenses and regenerate the notices with node scripts/notices.mjs --write",
  );
}

if (import.meta.main) {
  if (process.argv[2] === "--write") writeFileSync(reviewed, notices());
  else copyFileSync(reviewed, `dist/${name}`);
}
