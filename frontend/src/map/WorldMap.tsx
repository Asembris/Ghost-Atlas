import { useEffect, useRef, useState } from "react";
import type { Evidence } from "../evidence";
import { n, scopes } from "../format";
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

function paint(canvas: HTMLCanvasElement, points: Cluster[], width: number, focus: Region | null) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const h = width / 2;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.scale(ratio, ratio);
  const css = getComputedStyle(canvas);
  ctx.strokeStyle = css.getPropertyValue("--grid");
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let i = 1; i < 12; i++) {
    const offset = (i * width) / 12;
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset, h);
    if (i < 6) {
      ctx.moveTo(0, offset);
      ctx.lineTo(width, offset);
    }
  }
  ctx.stroke();
  const base = css.getPropertyValue("--points"),
    bold = css.getPropertyValue("--highlight");
  for (const selected of [false, true]) {
    ctx.fillStyle = selected ? bold : base;
    ctx.globalAlpha = focus && !selected ? 0.15 : 0.94;
    for (const point of points) {
      if ((point.region === (focus ?? "NA")) !== selected) continue;
      ctx.beginPath();
      ctx.arc(
        point.x * width,
        point.y * h,
        Math.min(4, 0.95 + Math.log2(point.count) * 0.44),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
}

type Props = { data: Evidence; scope: Scope; shown: Counts; label: string; reference?: boolean };
function Plot({
  data,
  scope,
  shown,
  focus,
  pick,
}: Omit<Props, "label"> & { focus: Region | null; pick: (r: Region) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const points = useRef<Cluster[]>([]);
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
        const draw = () => {
          if (!active || !canvas.clientWidth) return;
          try {
            if (width !== canvas.clientWidth) {
              width = canvas.clientWidth;
              points.current = cluster(geo, scope, shown, width);
            }
            paint(canvas, points.current, width, focus);
            setStatus("ready");
          } catch {
            setStatus("failed");
          }
        };
        observer = new ResizeObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(draw);
        });
        observer.observe(canvas);
        draw();
      })
      .catch(() => {
        if (active) setStatus("failed");
      });
    return () => {
      active = false;
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [data, scope, shown, focus, attempt]);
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
          for (const c of points.current) {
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
      {status !== "ready" && (
        <div className="map-message" aria-live="polite">
          {status === "loading" ? (
            "Loading local coordinates…"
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
  return (
    <div className="geography">
      <div className="map-title">
        <strong>{label}</strong>
        <span>
          {n(total)} / {n(eligible)} represented
        </span>
      </div>
      <Plot data={data} scope={scope} shown={shown} focus={focus} pick={pick} />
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
        <span>
          {reference
            ? "Source scope only"
            : total < eligible
              ? `${n(eligible - total)} missing`
              : "Full coverage"}
        </span>
      </div>
      <p className="hint">
        Reconstructed from CSV coordinates. Larger dots group more records. Select a dot or a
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
            <tr key={region} className={focus === region ? "highlight" : undefined}>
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
