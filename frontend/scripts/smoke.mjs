import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { files, headersFor } from "./output.mjs";

export const production = "https://ghost-atlas-liart.vercel.app";
export const mime = {
  ".html": "text/html",
  ".txt": "text/plain",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".bin": "application/octet-stream",
};

export async function smoke(site, origin) {
  for (const name of files(site)) {
    const path = name === "index.html" ? "/" : `/${name}`;
    const response = await fetch(new URL(path, origin), {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, 200, `HTTP ${response.status} on ${path}`);
    const type = response.headers.get("content-type")?.split(";")[0];
    assert.equal(
      type === "application/javascript" ? "text/javascript" : type,
      mime[extname(name)],
      `Wrong MIME on ${path}`,
    );
    // Never print a response body (the alias could still point at another release).
    assert.ok(
      readFileSync(join(site, name)).equals(Buffer.from(await response.arrayBuffer())),
      `Content mismatch on ${path}`,
    );
    const expected = headersFor(path);
    for (const [key, value] of Object.entries(expected)) {
      const actual = response.headers.get(key);
      if (key === "Cache-Control") {
        const directives = actual?.toLowerCase().split(/,\s*/);
        for (const directive of value.split(", "))
          assert.ok(directives?.includes(directive), `Missing ${directive} on ${path}`);
      } else {
        assert.ok(actual === value, `Unexpected ${key} on ${path}`);
      }
    }
  }
  const absent = await fetch(new URL("/not-a-ghost-atlas-asset", origin), {
    method: "HEAD",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(absent.status, 404, "Unknown paths must not return the exhibit");
}

if (import.meta.main) {
  const site = join(process.argv[2], ".vercel", "output", "static");
  // Allow the public production alias to converge. Never follow login redirects.
  for (let attempt = 1; ; attempt++) {
    try {
      await smoke(site, production);
      console.log("Verified public HTML, every asset, response policies and 404");
      break;
    } catch (error) {
      if (attempt === 5) throw error;
      await wait(attempt * 2000);
    }
  }
}
