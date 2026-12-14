import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Pin the existing Hobby project without putting private account IDs in Git.
// A token scoped to a different account must never create a new project.
const TEAM = "29c0e9a204826faae37817bb4c637ff7d8a6d52c592dfe2372b8a10be66c18bd";
const PROJECT = "f7a5178babc107b8ff47ccd75dc632813d171edf6d19279bc70d22a5c79c5aeb";
const fingerprint = (id) => createHash("sha256").update(id).digest("hex");

export function pinnedTarget({ VERCEL_ORG_ID: teamId, VERCEL_PROJECT_ID: projectId }) {
  assert.ok(teamId && fingerprint(teamId) === TEAM, "Check the VERCEL_ORG_ID Actions variable");
  assert.ok(
    projectId && fingerprint(projectId) === PROJECT,
    "Check the VERCEL_PROJECT_ID Actions variable",
  );
  return { teamId, projectId };
}

// A PR can verify configuration without a token, a network request or a deployment.
if (import.meta.main) {
  pinnedTarget(process.env);
  console.log("Both repository variables match the pinned Vercel target");
}

async function api(resource, path) {
  const response = await fetch(`https://api.vercel.com${path}`, {
    headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  // Never log the response, authorization header, request URL or private IDs.
  if (!response.ok) throw new Error(`Vercel ${resource} lookup failed (HTTP ${response.status})`);
  return response.json();
}

export async function verifyTarget({ teamId, projectId }, lookup = api) {
  const scope = encodeURIComponent(teamId);
  const team = await lookup("team", `/v2/teams/${scope}`);
  assert.ok(
    team.id === teamId && team.billing?.plan === "hobby",
    "Expected the configured Hobby team",
  );
  const project = await lookup(
    "project",
    `/v9/projects/${encodeURIComponent(projectId)}?teamId=${scope}`,
  );
  assert.ok(
    project.accountId === teamId && project.id === projectId && project.name === "ghost-atlas",
    "Wrong project",
  );
  assert.ok(
    !project.link ||
      (project.link.type === "github" &&
        project.link.org === "Asembris" &&
        project.link.repo === "Ghost-Atlas"),
    "Unexpected Git link",
  );
}
