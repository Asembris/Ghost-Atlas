import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";

const security = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "connect-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

export const config = {
  version: 3,
  routes: [
    { src: "/(.*)", headers: security, continue: true },
    {
      src: "/(index\\.html|THIRD_PARTY_NOTICES\\.txt)?",
      headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
      continue: true,
    },
    {
      src: "/assets/(.*)",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
      continue: true,
    },
    { handle: "filesystem" },
  ],
};

// Only these header-only rules are emulated locally. Real routing is verified after release.
export function headersFor(path) {
  return Object.assign(
    {},
    ...config.routes
      .filter(({ src }) => src && new RegExp(`^${src}$`).test(path))
      .map((route) => route.headers),
  );
}

export function files(root) {
  const entries = [];
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    assert.ok(entry.isFile() || entry.isDirectory(), "Unexpected link or special file");
    if (entry.isFile())
      entries.push(relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
  }
  return entries.sort();
}

export function digest(root) {
  const manifest = files(root).map((name) => [
    name,
    createHash("sha256")
      .update(readFileSync(join(root, name)))
      .digest("hex"),
  ]);
  return createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
}

if (import.meta.main) {
  const [operation, directory] = process.argv.slice(2);
  const output = join(directory, ".vercel", "output");
  if (operation === "pack") {
    assert.equal(JSON.parse(readFileSync("../vercel.json", "utf8")).git.deploymentEnabled, false);
    await import("./check-dist.mjs");
    // Refuse an existing staging directory, including local Vercel state.
    mkdirSync(directory);
    mkdirSync(output, { recursive: true });
    const site = join(output, "static");
    cpSync("dist", site, { recursive: true });
    assert.equal(digest(site), digest("dist"));
    writeFileSync(join(output, "config.json"), JSON.stringify(config));
    const hash = digest(output);
    console.log("Prebuilt SHA-256", hash);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `digest=${hash}\n`);
  } else {
    assert.equal(operation, "verify");
    assert.equal(digest(output), process.env.EXPECTED_DIGEST, "Prebuilt artifact changed");
    console.log("Verified tested prebuilt output");
  }
}
