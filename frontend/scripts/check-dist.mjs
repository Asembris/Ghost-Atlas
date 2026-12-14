import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// Only the entry HTML and hashed application bundles belong in this static site.
const files = readdirSync("dist", { recursive: true, withFileTypes: true });
let bytes = 0;
for (const file of files) {
  const path = join(file.parentPath, file.name).replaceAll("\\", "/");
  if (path === "dist/assets" && file.isDirectory()) continue;
  if (!file.isFile() || !/^dist\/(index\.html|assets\/[\w-]+\.(js|css))$/.test(path))
    throw new Error("Unexpected output path");
  const body = readFileSync(path, "utf8");
  if (
    /\.sentry\.io|\.private[\\/]|sntry\w*_|nvapi-|gen_ai\.conversation|trace_id|span_id|NVIDIA_API_KEY|SENTRY_DSN|sourceMappingURL|[a-z]:[\\/]users[\\/]/i.test(
      body,
    )
  )
    throw new Error("Unexpected private or debug data");
  bytes += gzipSync(body).length;
}
const html = readFileSync("dist/index.html", "utf8");
for (const type of ["js", "css"]) {
  if (
    !files.some((file) => file.name.endsWith(`.${type}`) && html.includes(`/assets/${file.name}`))
  )
    throw new Error("Missing built asset");
}
if (bytes > 150 * 1024) throw new Error("Initial static bundle exceeds 150 KiB gzip");
console.log("Static output verified,", bytes, "bytes gzip");
