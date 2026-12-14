import type { Evidence, Step } from "../evidence";

export type Scope = keyof Evidence["tasks"];
export const regions = ["AF", "AN", "AS", "EU", "NA", "OC", "SA"] as const;
export type Region = (typeof regions)[number];
export const names = {
  AF: "Africa",
  AN: "Antarctica",
  AS: "Asia",
  EU: "Europe",
  NA: "North America",
  OC: "Oceania",
  SA: "South America",
};
export type Counts = Partial<Record<Region, number>>;

export function scopeOf(step: Step): Scope {
  if (step.tool === "country_name") return step.args.name === "Namibia" ? "T4" : "T6";
  if ("code" in step.args && step.args.code) return step.args.code === "NA" ? "T4" : "T6";
  if (!("scope" in step.args)) throw new Error("Unknown scope");
  if (step.args.continents) return "T5";
  return step.args.scope === "scheduled" ? "T2" : step.args.scope === "airports" ? "T1" : "T3";
}

// Country task truth uses country keys. A raw tool always groups by continent.
// The file and tests independently check which continent contains each cohort.
export function expected(data: Evidence, scope: Scope): Counts {
  const { counts, total } = data.tasks[scope];
  if (scope === "T4") return { AF: total };
  if (scope === "T6") return { NA: total };
  return counts;
}

export function decode(bytes: Uint8Array, rows: number) {
  if (bytes.length !== rows * 7) throw new Error("Unexpected map length");
  const x = new Float64Array(rows),
    y = new Float64Array(rows),
    flags = new Uint8Array(rows);
  function word(i: number) {
    return ((bytes[i] ?? 0) * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0)) / 0xffffff;
  }
  for (let i = 0; i < rows; i++) {
    const flag = bytes[i * 7 + 6];
    if (flag === undefined || flag > 127 || (flag & 7) === 7 || (flag & 96) === 96)
      throw new Error("Invalid membership");
    x[i] = word(i * 7);
    y[i] = 1 - word(i * 7 + 3);
    flags[i] = flag;
  }
  return { x, y, flags };
}
export type Geometry = ReturnType<typeof decode>;
function includes(scope: Scope, flag: number) {
  switch (scope) {
    case "T1":
      return Boolean(flag & 8);
    case "T2":
      return Boolean(flag & 16);
    case "T3":
      return true;
    case "T4":
      return Boolean(flag & 32);
    case "T5":
      return Boolean(flag & 8) && ((flag & 7) === 2 || (flag & 7) === 3);
    case "T6":
      return Boolean(flag & 64);
  }
}

export type Cluster = { x: number; y: number; count: number; region: Region };

// Stable grid per viewport, independent buckets for each region. Plot the mean
// projected point, retaining every coincident row in the cluster count.
export function cluster(geo: Geometry, scope: Scope, shown: Counts, width: number) {
  const cells = new Map<number, Cluster>();
  const columns = Math.max(2, Math.floor(width / 3));
  const rows = Math.ceil(columns / 2);
  const counts: Counts = {};
  for (let i = 0; i < geo.flags.length; i++) {
    const flag = geo.flags[i] ?? 0;
    const region = regions[flag & 7];
    if (!region || !includes(scope, flag) || shown[region] === undefined) continue;
    const x = geo.x[i] ?? 0,
      y = geo.y[i] ?? 0;
    const key =
      (Math.min(rows - 1, Math.floor(y * rows)) * columns +
        Math.min(columns - 1, Math.floor(x * columns))) *
        8 +
      (flag & 7);
    const c = cells.get(key);
    if (c) {
      c.x += x;
      c.y += y;
      c.count++;
    } else cells.set(key, { x, y, count: 1, region });
    counts[region] = (counts[region] ?? 0) + 1;
  }
  if (regions.some((r) => counts[r] !== shown[r]))
    throw new Error("Map totals differ from exhibit");
  const points = Array.from(cells.values());
  for (const c of points) {
    c.x /= c.count;
    c.y /= c.count;
  }
  return points;
}
