import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { parseEvidence } from "./src/evidence.ts";

// Pin the sole external input before embedding it. Never serve the parent directory.
const raw = readFileSync(new URL("../exports/ghost-atlas.v1.json", import.meta.url), "utf8");
if (
  createHash("sha256").update(raw).digest("hex") !==
  "7e11bd73118792072c2d06af241acf7a24d9165d58151cf174f92e272e7b3c98"
) {
  throw new Error("Unrecognized public exhibit. Review its provenance before updating the pin.");
}
parseEvidence(raw);

export default defineConfig({
  plugins: [react()],
  envDir: false,
  publicDir: false,
  server: { fs: { strict: true, allow: [fileURLToPath(new URL(".", import.meta.url))] } },
  define: { __PUBLIC_EXHIBIT__: JSON.stringify(raw) },
  test: { environment: "jsdom" },
});
