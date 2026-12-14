import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { digest, files } from "./output.mjs";

// Pin the existing Hobby project without putting private account IDs in Git.
// A token scoped to a different account must never create a new project.
const TEAM = "29c0e9a204826faae37817bb4c637ff7d8a6d52c592dfe2372b8a10be66c18bd";
const PROJECT = "f7a5178babc107b8ff47ccd75dc632813d171edf6d19279bc70d22a5c79c5aeb";
const fingerprint = (id) => createHash("sha256").update(id).digest("hex");

async function api(path) {
  const response = await fetch(`https://api.vercel.com${path}`, {
    headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Vercel target lookup failed (HTTP ${response.status})`);
  return response.json();
}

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
const { teams } = await api("/v2/teams?limit=100");
const team = teams.find(({ id }) => fingerprint(id) === TEAM);
assert.ok(team?.billing?.plan === "hobby", "Expected the configured Hobby team");
const project = await api(`/v9/projects/ghost-atlas?teamId=${encodeURIComponent(team.id)}`);
assert.ok(
  project.accountId === team.id &&
    fingerprint(project.id) === PROJECT &&
    project.name === "ghost-atlas",
  "Wrong project",
);
assert.ok(
  !project.link ||
    (project.link.type === "github" &&
      project.link.org === "Asembris" &&
      project.link.repo === "Ghost-Atlas"),
  "Unexpected Git link",
);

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
        VERCEL_ORG_ID: team.id,
        VERCEL_PROJECT_ID: project.id,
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
