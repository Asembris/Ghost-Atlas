import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Evidence } from "../evidence";
import { n, scopes } from "../format";
import { useReducedMotion } from "../motion";
import {
  type Cluster,
  type Counts,
  cluster,
  expected,
  names,
  type Region,
  regions,
  type Scope,
} from "./geometry";
import { getLayer } from "./layer";

const ease = (t: number) => 1 - (1 - t) ** 3;
const radius = (count: number) => Math.min(3.4, 0.85 + Math.log2(count) * 0.42);

type Layers = { points: Cluster[]; ghosts: Cluster[] };

// Paint the fixed world frame. `t` runs 0 → 1 once when a layer mounts: present
// highlighted records ignite from rings, absent groups drain into hollow ghosts.
// Settled frames (t = 1) are identical with or without motion.
function paint(
  canvas: HTMLCanvasElement,
  layers: Layers,
  width: number,
  focus: Region | null,
  t = 1,
) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const h = width / 2;
  const w = Math.round(width * ratio),
    hh = Math.round(h * ratio);
  if (canvas.width !== w || canvas.height !== hh) {
    canvas.width = w;
    canvas.height = hh;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, h);
  const css = getComputedStyle(canvas);
  const color = (name: string) => css.getPropertyValue(name).trim();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = color("--grid");
  ctx.beginPath();
  for (let i = 1; i < 12; i++) {
    const offset = (i * width) / 12;
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset, h);
    if (i < 6 && i !== 3) {
      ctx.moveTo(0, offset);
      ctx.lineTo(width, offset);
    }
  }
  ctx.stroke();
  ctx.strokeStyle = color("--grid-strong");
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(width, h / 2);
  ctx.stroke();

  const hl = focus ?? "NA";
  const k = ease(t);
  const dot = (p: Cluster, scale = 1) => {
    ctx.moveTo(p.x * width + radius(p.count) * scale, p.y * h);
    ctx.arc(p.x * width, p.y * h, radius(p.count) * scale, 0, Math.PI * 2);
  };
  // Other regions, dimmed while a region is selected.
  ctx.fillStyle = color("--points");
  ctx.globalAlpha = focus ? 0.2 : 0.82;
  ctx.beginPath();
  for (const p of layers.points) if (p.region !== hl) dot(p);
  ctx.fill();
  // Ghosts: CSV positions of groups absent from this result.
  if (layers.ghosts.length) {
    if (k < 1) {
      ctx.fillStyle = color("--highlight");
      ctx.globalAlpha = 0.94 * (1 - k);
      ctx.beginPath();
      for (const p of layers.ghosts) dot(p, 1 - 0.5 * k);
      ctx.fill();
    }
    ctx.strokeStyle = color("--ghost");
    ctx.lineWidth = 0.75;
    ctx.globalAlpha = 0.5 * k;
    ctx.beginPath();
    for (const p of layers.ghosts) dot(p, 1.15);
    ctx.stroke();
  }
  // Highlighted region: a soft sodium halo, then the counted records.
  const lit = layers.points.filter((p) => p.region === hl);
  if (lit.length) {
    if (k < 1) {
      ctx.strokeStyle = color("--ghost");
      ctx.lineWidth = 0.75;
      ctx.globalAlpha = 0.5 * (1 - k);
      ctx.beginPath();
      for (const p of lit) dot(p, 1.15);
      ctx.stroke();
    }
    ctx.fillStyle = color("--highlight");
    ctx.globalAlpha = 0.07 * k;
    ctx.beginPath();
    for (const p of lit) dot(p, 3);
    ctx.fill();
    ctx.globalAlpha = 0.95 * k;
    ctx.beginPath();
    for (const p of lit) dot(p, 0.35 + 0.65 * k);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

type Props = { data: Evidence; scope: Scope; shown: Counts; label: string; reference?: boolean };
function Plot({
  data,
  scope,
  shown,
  focus,
  pick,
  reference,
}: Omit<Props, "label"> & { focus: Region | null; pick: (r: Region) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const layers = useRef<Layers>({ points: [], ghosts: [] });
  const settled = useRef(false);
  const still = useReducedMotion();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const canvas = ref.current;
    if (attempt > 0) setStatus("loading");
    if (!canvas) return;
    let active = true;
    let observer: ResizeObserver | undefined;
    let frame = 0;
    getLayer(data.loads.A.rows)
      .then((geo) => {
        if (!active) return;
        let width = 0;
        const truth = expected(data, scope);
        const absent = Object.fromEntries(
          regions
            .filter((r) => !reference && shown[r] === undefined && truth[r])
            .map((r) => [r, truth[r]]),
        );
        const draw = (t = 1) => {
          if (!active || !canvas.clientWidth) return;
          try {
            if (width !== canvas.clientWidth) {
              width = canvas.clientWidth;
              layers.current = {
                points: cluster(geo, scope, shown, width),
                ghosts: Object.keys(absent).length ? cluster(geo, scope, absent, width) : [],
              };
            }
            paint(canvas, layers.current, width, focus, t);
            setStatus("ready");
          } catch {
            setStatus("failed");
          }
        };
        // An observer always sends an initial notification. It must not
        // cancel the first paint loop. That loop already reads the live width.
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(() => {
            if (!active || !settled.current || width === canvas.clientWidth) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => draw());
          });
          observer.observe(canvas);
        }
        if (settled.current || still || focus !== null) {
          settled.current = true;
          draw();
          return;
        }
        // One illustrative transition per layer. It carries no timing information.
        const begin = performance.now();
        const step = (now: number) => {
          const t = Math.max(0, Math.min(1, (now - begin) / 1100));
          draw(t);
          if (t < 1 && active) frame = requestAnimationFrame(step);
          else settled.current = true;
        };
        draw(0);
        frame = requestAnimationFrame(step);
      })
      .catch(() => {
        if (active) setStatus("failed");
      });
    return () => {
      active = false;
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [data, scope, shown, focus, attempt, reference, still]);
  return (
    <div className="plot">
      <canvas
        ref={ref}
        role="img"
        aria-label="Airport positions by continent. Use the table below to highlight a region."
        data-state={status}
        onPointerUp={(event) => {
          if (status !== "ready") return;
          const box = event.currentTarget.getBoundingClientRect();
          let distance = 14,
            nearest: Region | undefined;
          for (const c of layers.current.points) {
            const d = Math.hypot(
              c.x * box.width + box.left - event.clientX,
              c.y * box.height + box.top - event.clientY,
            );
            if (d < distance) {
              nearest = c.region;
              distance = d;
            }
          }
          if (nearest) pick(nearest);
        }}
      />
      <div className="ticks" aria-hidden="true">
        {[-120, -60, 0, 60, 120].map((lon) => (
          <span key={lon} className="lon" style={{ left: `${((lon + 180) / 360) * 100}%` }}>
            {lon === 0 ? "0°" : `${Math.abs(lon)}°${lon < 0 ? "W" : "E"}`}
          </span>
        ))}
        {[60, 30, 0, -30, -60].map((lat) => (
          <span key={lat} className="lat" style={{ top: `${((90 - lat) / 180) * 100}%` }}>
            {lat === 0 ? "0°" : `${Math.abs(lat)}°${lat < 0 ? "S" : "N"}`}
          </span>
        ))}
      </div>
      {status !== "ready" && (
        <div className="map-message" aria-live="polite">
          {status === "loading" ? (
            <>
              <span className="pulse" aria-hidden="true" />
              Loading local coordinates…
            </>
          ) : (
            <>
              Map unavailable. Counts are still available.
              <button type="button" onClick={() => retry(attempt + 1)}>
                Retry map
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function WorldMap({ data, scope, shown, label, reference }: Props) {
  const [selected, setSelected] = useState<Region | null>(null);
  const truth = expected(data, scope);
  const focus = selected && shown[selected] ? selected : null;
  const pick = (r: Region) => setSelected(r === focus ? null : r);
  const total = Object.values(shown).reduce((a, b) => a + b, 0);
  const eligible = data.tasks[scope].total;
  const order = regions
    .filter((r) => truth[r] !== undefined)
    .sort((a, b) => (truth[b] ?? 0) - (truth[a] ?? 0));
  const absent = !reference && order.some((r) => shown[r] === undefined);
  return (
    <div className="geography">
      <div className="map-title">
        <strong>{label}</strong>
        <span>
          {n(total)} / {n(eligible)} represented
        </span>
        <span
          className="meter"
          aria-hidden="true"
          style={{ "--cover": Math.min(1, total / eligible) } as CSSProperties}
        />
      </div>
      <Plot
        data={data}
        scope={scope}
        shown={shown}
        focus={focus}
        pick={pick}
        reference={reference}
      />
      <div className="legend" aria-live="polite">
        <span>
          {focus
            ? `${names[focus]} · ${n(shown[focus] ?? 0)}`
            : shown.NA
              ? `North America · ${n(shown.NA)}`
              : truth.NA
                ? "North America absent"
                : scopes[scope]}
        </span>
        <span data-missing={!reference && total < eligible}>
          {reference
            ? "Source scope only"
            : total < eligible
              ? `${n(eligible - total)} missing`
              : "Full coverage"}
        </span>
      </div>
      <p className="hint key">
        <span className="glyph lit" aria-hidden="true" /> Highlighted{" "}
        <span className="glyph dim" aria-hidden="true" /> Other continents
        {absent && (
          <>
            {" "}
            <span className="glyph ring" aria-hidden="true" /> Hollow rings mark CSV positions
            absent from this result
          </>
        )}
        . Reconstructed from CSV coordinates. Larger dots group more records. Select a dot or a
        continent to highlight it.
      </p>
      <table className="geotable">
        <caption>
          {scopes[scope]} · {label}
        </caption>
        <thead>
          <tr>
            <th scope="col">Continent</th>
            <th scope="col">Shown</th>
            <th scope="col">CSV</th>
          </tr>
        </thead>
        <tbody>
          {order.map((region) => (
            <tr
              key={region}
              className={focus === region ? "highlight" : undefined}
              data-absent={shown[region] === undefined || undefined}
            >
              <th scope="row">
                {shown[region] ? (
                  <button
                    type="button"
                    aria-pressed={focus === region}
                    onClick={() => pick(region)}
                  >
                    {names[region]}
                  </button>
                ) : (
                  names[region]
                )}
              </th>
              <td>{shown[region] === undefined ? "Absent" : n(shown[region])}</td>
              <td>{n(truth[region] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
