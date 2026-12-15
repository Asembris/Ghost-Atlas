import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { config, digest, files, headersFor } from "./output.mjs";
import { mime, smoke } from "./smoke.mjs";

const root = join(process.argv[2], ".vercel", "output");
const site = join(root, "static");
assert.deepEqual(JSON.parse(readFileSync(join(root, "config.json"), "utf8")), config);
assert.equal(digest(site), digest("dist"));
const names = files(site);
assert.equal(names.length, 10);
assert.ok(names.includes("THIRD_PARTY_NOTICES.txt"));
assert.deepEqual(files(root), ["config.json", ...names.map((name) => `static/${name}`)]);
assert.match(headersFor("/")["Content-Security-Policy"], /default-src 'none'/);
assert.match(headersFor("/")["Cache-Control"], /must-revalidate/);
assert.match(headersFor("/assets/example.js")["Cache-Control"], /immutable/);

let fault;
const server = createServer((req, res) => {
  const name = req.url === "/" ? "index.html" : req.url.slice(1);
  if (!names.includes(name)) return res.writeHead(404).end();
  const headers = headersFor(req.url);
  if (fault === "policy") delete headers["Content-Security-Policy"];
  if (fault === "cache") headers["Cache-Control"] = "no-store";
  res.writeHead(200, { ...headers, "Content-Type": mime[extname(name)] });
  res.end(fault === "content" && name.endsWith(".bin") ? "" : readFileSync(join(site, name)));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  await smoke(site, origin);
  for (const [mode, reason] of [
    ["policy", /Unexpected Content-Security-Policy/],
    ["cache", /Missing public/],
    ["content", /Content mismatch/],
  ]) {
    fault = mode;
    await assert.rejects(smoke(site, origin), reason);
  }
  console.log("Local release checks passed including policy, cache and content failure cases");
} finally {
  server.close();
}
