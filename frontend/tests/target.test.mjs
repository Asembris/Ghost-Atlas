// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { pinnedTarget, verifyTarget } from "../scripts/target.mjs";

const target = { teamId: "test-team", projectId: "test-project" };
const team = { id: target.teamId, billing: { plan: "hobby" } };
const project = {
  id: target.projectId,
  accountId: team.id,
  name: "ghost-atlas",
  link: { type: "github", org: "Asembris", repo: "Ghost-Atlas" },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("rejects missing and unrecognized target variables before lookup", () => {
  expect(() => pinnedTarget({})).toThrow(/VERCEL_ORG_ID/);
  expect(() => pinnedTarget({ VERCEL_ORG_ID: team.id })).toThrow(/VERCEL_ORG_ID/);
});

it("reads just the configured team and its project with redirects disabled", async () => {
  vi.stubEnv("VERCEL_TOKEN", "test-only");
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json(team))
    .mockResolvedValueOnce(Response.json(project));
  vi.stubGlobal("fetch", get);
  await verifyTarget(target);
  expect(get.mock.calls.map(([url]) => url)).toEqual([
    "https://api.vercel.com/v2/teams/test-team",
    "https://api.vercel.com/v9/projects/test-project?teamId=test-team",
  ]);
  for (const [, options] of get.mock.calls) {
    expect(options.redirect).toBe("error");
    expect(options.headers.Authorization).toBe("Bearer test-only");
  }
});

it.each(["team", "project"])(
  "fails closed on a %s 403 with no discovery fallback or response leak",
  async (resource) => {
    const get = vi.fn();
    if (resource === "project") get.mockResolvedValueOnce(Response.json(team));
    get.mockResolvedValueOnce(new Response("private details", { status: 403 }));
    vi.stubGlobal("fetch", get);
    await expect(verifyTarget(target)).rejects.toThrow(
      new Error(`Vercel ${resource} lookup failed (HTTP 403)`),
    );
    expect(get).toHaveBeenCalledTimes(resource === "team" ? 1 : 2);
  },
);

it.each([
  ["team ID", { ...team, id: "other" }, project],
  ["plan", { ...team, billing: { plan: "pro" } }, project],
  ["project ID", team, { ...project, id: "other" }],
  ["owner", team, { ...project, accountId: "other" }],
  ["name", team, { ...project, name: "other" }],
  ["linked repository", team, { ...project, link: { ...project.link, repo: "other" } }],
])("rejects a different %s", async (_field, remoteTeam, remoteProject) => {
  const get = vi.fn().mockResolvedValueOnce(remoteTeam).mockResolvedValueOnce(remoteProject);
  await expect(verifyTarget(target, get)).rejects.toThrow(
    /configured Hobby team|Wrong project|Unexpected Git link/,
  );
});
