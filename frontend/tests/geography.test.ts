import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseEvidence } from "../src/evidence";
import { cluster, decode, expected, type Scope, scopeOf } from "../src/map/geometry";

const data = parseEvidence(__PUBLIC_EXHIBIT__);
const bytes = readFileSync("src/map/airports.bin");
const geo = decode(bytes, data.loads.A.rows);

it("checks all six reconstructed scopes against the task totals", () => {
  for (const key of Object.keys(data.tasks)) {
    const task = key as Scope;
    const points = cluster(geo, task, expected(data, task), 840);
    expect(points.reduce((sum, c) => sum + c.count, 0)).toBe(data.tasks[task].total);
    expect(points.every((c) => c.x >= 0 && c.x <= 1 && c.y >= 0 && c.y <= 1)).toBe(true);
  }
});

it("checks every tool scope and visible grouping independently of viewport size", () => {
  let calls = 0;
  for (const run of Object.values(data.runs)) {
    for (const s of run.steps) {
      const scope = scopeOf(s);
      expect(data.tasks[scope].total).toBe(s.eligible);
      const shown = s.continents ?? expected(data, scope);
      for (const width of [300, 1200]) {
        const points = cluster(geo, scope, shown, width);
        expect(points.reduce((sum, c) => sum + c.count, 0)).toBe(
          s.continents ? s.returned : s.eligible,
        );
      }
      calls++;
    }
  }
  expect(calls).toBe(data.summary.all.tools);
});

it("preserves clustered positions across replay and ignores only the absent group", () => {
  const full = expected(data, "T1");
  const { NA, ...missing } = full;
  const before = cluster(geo, "T1", full, 550);
  const after = cluster(geo, "T1", missing, 550);
  expect(after).toEqual(before.filter((c) => c.region !== "NA"));
  expect(before.filter((c) => c.region === "NA").reduce((n, c) => n + c.count, 0)).toBe(NA);
  expect(cluster(geo, "T1", full, 550)).toEqual(before);
  expect(() => cluster(geo, "T1", { ...full, NA: 1 }, 550)).toThrow();
});

it("keeps country membership distinct from continent membership", () => {
  const namibia = cluster(geo, "T4", expected(data, "T4"), 620);
  expect(namibia.every((c) => c.region === "AF" && c.y > 0.5 && c.x > 0.5)).toBe(true);
  expect(namibia.reduce((n, c) => n + c.count, 0)).toBe(303);
  expect(cluster(geo, "T6", expected(data, "T6"), 620).every((c) => c.region === "NA")).toBe(true);
  expect(() => decode(bytes.subarray(1), data.loads.A.rows)).toThrow();
  const invalid = bytes.slice(0, 7);
  invalid[6] = 255;
  expect(() => decode(invalid, 1)).toThrow();
});
