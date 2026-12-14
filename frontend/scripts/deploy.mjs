import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { digest, files } from "./output.mjs";
import { pinnedTarget, verifyTarget } from "./target.mjs";

const {
  GITHUB_EVENT_NAME,
  GITHUB_REF,
  GITHUB_REPOSITORY,
  VERCEL_TOKEN,
  EXPECTED_DIGEST,
  RUNNER_TEMP,
} = process.env;
assert.equal(GITHUB_EVENT_NAME, "push");
assert.equal(GITHUB_REF, "refs/heads/main");
assert.equal(GITHUB_REPOSITORY, "Asembris/Ghost-Atlas");
assert.ok(VERCEL_TOKEN, "Configure the VERCEL_TOKEN Actions secret before deploying");
const cwd = join(RUNNER_TEMP, "release");
const output = join(cwd, ".vercel", "output");
assert.equal(digest(output), EXPECTED_DIGEST, "Untested prebuilt output");
const target = pinnedTarget(process.env);
await verifyTarget(target);

function vercel(...args) {
  const result = spawnSync(
    "vercel",
    ["deploy", "--prebuilt", "--prod", "--non-interactive", ...args],
    {
      cwd,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        CI: "1",
        VERCEL_TELEMETRY_DISABLED: "1",
        VERCEL_TOKEN,
        VERCEL_ORG_ID: target.teamId,
        VERCEL_PROJECT_ID: target.projectId,
      },
    },
  );
  // Keep raw CLI output and private deployment URLs out of Actions logs.
  if (result.status !== 0)
    throw new Error(
      `Vercel ${args.length ? "preflight" : "release"} failed (exit ${result.status})`,
    );
  return result.stdout;
}
const preview = JSON.parse(vercel("--dry", "--json"));
const intended = files(output).map((name) => `.vercel/output/${name}`);
assert.ok(
  JSON.stringify(preview.files.map((file) => file.path).sort()) === JSON.stringify(intended),
  "Unexpected upload manifest",
);
assert.equal(digest(output), EXPECTED_DIGEST);
console.log("Hobby project and upload manifest verified");
vercel();
console.log("Production release completed");
