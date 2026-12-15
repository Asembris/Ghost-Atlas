"""Regenerate the README artwork from the pinned evidence.

Every plotted dot is a cell of real airports from data/airports.csv, and every
figure is read from exports/ghost-atlas.v1.json at build time. Run from the
repository root with the frontend dependencies installed (for the OFL fonts):

    uv run --frozen --with "fonttools[woff]==4.69.1" python docs/readme/make_art.py

The output SVGs are self-contained: subset fonts are embedded, no network.
"""

from __future__ import annotations

import base64
import csv
import io
import json
from collections import Counter
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
FONTS = ROOT / "frontend" / "node_modules"
EXHIBIT = json.loads((ROOT / "exports" / "ghost-atlas.v1.json").read_text("utf-8"))
SCOPE = {"small_airport", "medium_airport", "large_airport"}

NIGHT, DEEP, PANEL, LIFT = "#06080c", "#0a0e15", "#0e131b", "#141b25"
PAPER, MUTED, FAINT = "#ede6d8", "#9aa3ae", "#6f7986"
SODIUM, EMBER, GHOST, SILVER, OK = "#ffb547", "#ff8a3d", "#8fe3f2", "#8ea3bd", "#9fe0b0"

SERIF = "'Instrument Serif','Iowan Old Style','Palatino Linotype',Georgia,serif"
MONO = "'JetBrains Mono',ui-monospace,'SF Mono',Consolas,monospace"
SANS = "'Inter Tight','Segoe UI',system-ui,-apple-system,sans-serif"


def n(value: int) -> str:
    return f"{value:,}"


# --------------------------------------------------------------------------- data
def airports() -> list[tuple[float, float, str]]:
    """T1 scope: small, medium and large airports, literal continent codes kept."""
    with (ROOT / "data" / "airports.csv").open(encoding="utf-8", newline="") as f:
        return [
            (float(r["longitude_deg"]), float(r["latitude_deg"]), r["continent"])
            for r in csv.DictReader(f)
            if r["type"] in SCOPE
        ]


def check(points: list[tuple[float, float, str]]) -> None:
    t1 = EXHIBIT["tasks"]["T1"]
    counts = Counter(c for _, _, c in points)
    assert len(points) == t1["total"] == 48060, len(points)
    assert dict(counts) == t1["counts"], counts
    r1 = EXHIBIT["runs"]["T1-A1"]["steps"][0]
    assert r1["returned"] == len(points) - counts["NA"] == 28022


def cells(points, box, lon0=-180.0, lon1=180.0, lat0=84.0, lat1=-60.0, step=1.0):
    """Bin into step-degree cells; returns {group: {size: [(x, y)]}}."""
    x0, y0, w, h = box
    sx, sy = w / (lon1 - lon0), h / (lat0 - lat1)
    bins: dict[str, Counter] = {"NA": Counter(), "rest": Counter()}
    for lon, lat, cont in points:
        if not (lat1 <= lat <= lat0):
            continue
        key = (int((lon - lon0) // step), int((lat0 - lat) // step))
        bins["NA" if cont == "NA" else "rest"][key] += 1
    out: dict[str, dict[int, list[tuple[float, float]]]] = {}
    for group, counter in bins.items():
        sizes: dict[int, list[tuple[float, float]]] = {0: [], 1: [], 2: [], 3: []}
        for (i, j), c in counter.items():
            x = x0 + (i + 0.5) * step * sx
            y = y0 + (j + 0.5) * step * sy
            size = 0 if c == 1 else 1 if c <= 3 else 2 if c <= 12 else 3
            sizes[size].append((x, y))
        out[group] = sizes
    return out


def dots(pts) -> str:
    """Zero-length round-capped segments: the cheapest dot in SVG."""
    return "".join(
        f"M{x:.1f} {y:.1f}h0" for x, y in sorted(pts, key=lambda p: (p[1], p[0]))
    )


# -------------------------------------------------------------------------- fonts
FONT_FILES = {
    "serif": (
        "Instrument Serif",
        "normal",
        "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2",
    ),
    "serif-i": (
        "Instrument Serif",
        "italic",
        "@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2",
    ),
    "mono": (
        "JetBrains Mono",
        "normal",
        "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
    ),
    "sans": (
        "Inter Tight",
        "normal",
        "@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2",
    ),
}


def font_face(kind: str, text: str) -> str:
    family, style, rel = FONT_FILES[kind]
    path = FONTS / rel
    if not path.is_file():
        raise FileNotFoundError(f"Missing {rel}. Run npm ci in frontend first.")
    font = TTFont(path, recalcTimestamp=False)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "tnum", "case"]
    # Preserve copyright and names. The full OFL accompanies the artwork.
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(text=text + " ")
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = "woff2"
    # Derive the subset's WOFF2 version from the font revision. Inheriting the
    # source wrapper's generic 1.0 changes bytes in the two variable fonts.
    font.flavorData = None
    font.save(buf)
    data = base64.b64encode(buf.getvalue()).decode()
    weight = "100 900" if kind in ("mono", "sans") else "400"
    return (
        f"@font-face{{font-family:'{family}';font-style:{style};font-weight:{weight};"
        f"src:url(data:font/woff2;base64,{data}) format('woff2')}}"
    )


class Text:
    """Collects the characters each font must carry."""

    def __init__(self) -> None:
        self.used: dict[str, set[str]] = {k: set() for k in FONT_FILES}

    def __call__(self, kind: str, s: str) -> str:
        self.used[kind].update(
            s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
        )
        return s

    def css(self) -> str:
        return "".join(
            font_face(k, "".join(sorted(v))) for k, v in self.used.items() if v
        )


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def svg(w: int, h: int, title: str, desc: str, style: str, body: str, t: Text) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
        f'role="img" aria-labelledby="t d"><title id="t">{esc(title)}</title>'
        f'<desc id="d">{esc(desc)}</desc><style>{t.css()}{style}</style>{body}</svg>\n'
    )


# --------------------------------------------------------------------------- hero
def hero(points) -> str:
    t = Text()
    W, H, LOOP = 1280, 640, 18
    box = (468, 118, 770, 309)  # x, y, w, h · 2.14 px per degree, 84N to 60S
    grid = cells(points, box)
    na, rest = grid["NA"], grid["rest"]
    widths = {0: 1.5, 1: 2.0, 2: 2.5, 3: 3.1}
    t1 = EXHIBIT["tasks"]["T1"]
    a1 = EXHIBIT["runs"]["T1-A1"]["steps"]

    # Phase windows as percentages of the loop.
    def pct(s: float) -> str:
        return f"{s / LOOP * 100:.2f}%"

    phases = [  # start, end seconds
        (0.0, 3.4),
        (3.6, 7.0),
        (7.2, 10.6),
        (10.8, 14.2),
        (14.4, 17.8),
    ]

    def window(name: str, a: float, b: float, fade: float = 0.35) -> str:
        if a <= 0:
            return (
                f"@keyframes {name}{{0%,{pct(b - fade)}{{opacity:1}}"
                f"{pct(b)},{pct(LOOP - fade)}{{opacity:0}}100%{{opacity:1}}}}"
            )
        return (
            f"@keyframes {name}{{0%,{pct(a)}{{opacity:0}}{pct(a + fade)},{pct(b - fade)}{{opacity:1}}"
            f"{pct(b)},100%{{opacity:0}}}}"
        )

    sweep0, sweep1 = 10.9, 12.6
    bx, by, bw, bh = box
    # North America sits west of 25°W: the recovery wipe ends there.
    na_right = bx + (-25 + 180) / 360 * bw
    reach = na_right - bx + 20
    style = (
        f".serif{{font-family:{SERIF}}}.mono{{font-family:{MONO};font-feature-settings:'tnum'}}"
        f".sans{{font-family:{SANS}}}"
        f".d{{fill:none;stroke-linecap:round}}"
        f".rest{{stroke:{SILVER};opacity:.55}}"
        f".lit{{stroke:{SODIUM}}}"
        f".ring{{stroke:{GHOST}}}.hole{{stroke:{NIGHT}}}"
        + "".join(window(f"p{i}", a, b) for i, (a, b) in enumerate(phases))
        + "".join(
            f".p{i}{{opacity:0;animation:p{i} {LOOP}s linear infinite}}"
            for i in range(5)
        )
        + ".p0{opacity:1}"
        # North America: lit, then gone, then swept back by the CSV read.
        + f"@keyframes lit{{0%,{pct(3.4)}{{opacity:1}}{pct(4.2)},{pct(sweep0)}{{opacity:0}}"
        f"{pct(sweep0 + 0.01)},100%{{opacity:1}}}}"
        + f"@keyframes ghost{{0%,{pct(3.5)}{{opacity:0}}{pct(4.3)},{pct(sweep1)}{{opacity:1}}"
        f"{pct(sweep1 + 0.8)},100%{{opacity:0}}}}"
        + f"@keyframes wipe{{0%,{pct(sweep0)}{{transform:translateX(0)}}"
        f"{pct(sweep0 + 0.01)}{{transform:translateX(-{reach:.0f}px)}}"
        f"{pct(sweep1)},100%{{transform:translateX(0)}}}}"
        + f"@keyframes scan{{0%,{pct(sweep0)}{{opacity:0;transform:translateX(0)}}"
        f"{pct(sweep0 + 0.15)}{{opacity:1}}{pct(sweep1 - 0.15)}{{opacity:1}}"
        f"{pct(sweep1)},100%{{opacity:0;transform:translateX({reach:.0f}px)}}}}"
        + ".lit-g{animation:lit 18s linear infinite}"
        + ".ghost-g{opacity:0;animation:ghost 18s linear infinite}"
        + ".wipe{animation:wipe 18s cubic-bezier(.65,0,.35,1) infinite}"
        + ".scan{opacity:0;animation:scan 18s cubic-bezier(.65,0,.35,1) infinite}"
        # Station progress and odometer.
        + "".join(
            f"@keyframes s{i}{{0%,{pct(a)}{{fill:{FAINT}}}{pct(a + 0.3)},{pct(b)}{{fill:{SODIUM}}}"
            f"{pct(b + 0.3)},100%{{fill:{FAINT}}}}}"
            f".s{i}{{animation:s{i} {LOOP}s linear infinite}}"
            for i, (a, b) in enumerate(phases)
        )
        + f"@keyframes bar{{0%{{transform:scaleX(0)}}100%{{transform:scaleX(1)}}}}"
        f".bar{{transform-origin:56px 0;animation:bar {LOOP}s linear infinite}}"
        + f"@keyframes odo{{0%,{pct(3.4)}{{transform:translateY(0)}}"
        f"{pct(4.2)},{pct(sweep0 + 0.4)}{{transform:translateY(-44px)}}"
        f"{pct(sweep1)},100%{{transform:translateY(-88px)}}}}"
        f".odo{{animation:odo {LOOP}s cubic-bezier(.65,0,.35,1) infinite}}"
        + f"@keyframes odoc{{0%,{pct(3.4)}{{fill:{PAPER}}}{pct(4.2)},{pct(sweep0 + 0.4)}{{fill:{GHOST}}}"
        f"{pct(sweep1)},100%{{fill:{PAPER}}}}}"
        + f"@keyframes tok{{0%,{pct(7.4)}{{opacity:0}}{pct(7.8)},{pct(10.4)}{{opacity:1}}"
        f"{pct(10.8)},100%{{opacity:0}}}}.tok{{opacity:0;animation:tok {LOOP}s linear infinite}}"
        + f"@keyframes nan{{0%,{pct(8.4)}{{opacity:0}}{pct(8.6)},{pct(10.4)}{{opacity:1}}"
        f"{pct(10.8)},100%{{opacity:0}}}}.nan{{opacity:0;animation:nan {LOOP}s linear infinite}}"
        + f"@keyframes strike{{0%,{pct(8.1)}{{transform:scaleX(0)}}{pct(8.4)},100%{{transform:scaleX(1)}}}}"
        f".strike{{transform-box:fill-box;transform-origin:left;animation:strike {LOOP}s ease-out infinite}}"
        + f"@keyframes lablit{{0%,{pct(3.4)}{{opacity:1}}{pct(3.8)},{pct(sweep1)}{{opacity:0}}"
        f"{pct(sweep1 + 0.4)},100%{{opacity:1}}}}.lablit{{animation:lablit {LOOP}s linear infinite}}"
        + f"@keyframes labgh{{0%,{pct(3.8)}{{opacity:0}}{pct(4.2)},{pct(sweep0)}{{opacity:1}}"
        f"{pct(sweep0 + 0.3)},100%{{opacity:0}}}}.labgh{{opacity:0;animation:labgh {LOOP}s linear infinite}}"
        + "@keyframes breathe{0%,100%{opacity:.55}50%{opacity:.9}}"
        ".halo{animation:breathe 6s ease-in-out infinite}"
        + "@media (prefers-reduced-motion:reduce){*{animation:none!important}"
        ".p0{opacity:0}.p1{opacity:1}.lit-g,.lablit{opacity:0}.ghost-g,.labgh{opacity:1}.odo{transform:translateY(-44px)}"
        f".s1{{fill:{SODIUM}}}.bar{{transform:scaleX(.3)}}}}"
    )

    na_defs = "".join(f'<path id="na{k}" d="{dots(v)}"/>' for k, v in na.items() if v)
    rest_paths = "".join(
        f'<path class="d rest" stroke-width="{widths[k]}" d="{dots(v)}"/>'
        for k, v in rest.items()
        if v
    )
    lit = "".join(
        f'<use href="#na{k}" class="d lit" stroke-width="{widths[k]}"/>'
        for k, v in na.items()
        if v
    )
    ring = "".join(
        f'<use href="#na{k}" class="d ring" stroke-width="{widths[k]:.1f}"/>'
        f'<use href="#na{k}" class="d hole" stroke-width="{max(widths[k] - 1.2, 0.4):.1f}"/>'
        for k, v in na.items()
        if v
    )
    grat = "".join(
        f'<line x1="{bx + (lon + 180) / 360 * bw:.1f}" y1="{by}" x2="{bx + (lon + 180) / 360 * bw:.1f}" y2="{by + bh}"/>'
        for lon in range(-150, 181, 30)
    ) + "".join(
        f'<line x1="{bx}" y1="{by + (84 - lat) / 144 * bh:.1f}" x2="{bx + bw}" y2="{by + (84 - lat) / 144 * bh:.1f}"/>'
        for lat in (60, 30, 0, -30)
    )
    head = [
        ("serif", "The answer", PAPER, False),
        ("serif", "was right.", PAPER, False),
        ("serif-i", "A continent", SODIUM, True),
        ("serif-i", "was missing.", SODIUM, True),
    ]
    headline = "".join(
        f'<text x="56" y="{214 + i * 60}" class="serif" font-size="64" '
        f'{"font-style=" + chr(34) + "italic" + chr(34) + " " if it else ""}fill="{col}" '
        f'letter-spacing="-.5">{t(kind, s)}</text>'
        for i, (kind, s, col, it) in enumerate(head)
    )

    stations = ["Answer", "Omission", "Shared load", "Recovery", "Repair"]
    captions = [
        (
            "FINAL REPORT",
            f"North America leads · {n(t1['counts']['NA'])} · total {n(t1['total'])} ✓",
        ),
        (
            "R1 · CONTINENT_COUNTS",
            f"{n(a1[0]['returned'])} of {n(a1[0]['eligible'])} grouped · North America absent",
        ),
        ("SHARED IMPORT", 'pandas default reads "NA" as missing · R3 repeats the loss'),
        (
            "R4 · RAW_COUNTS",
            f"independent CSV read · North America {n(a1[3]['continents']['NA'])} restored",
        ),
        ("REPAIRED ARM", "keep_default_na=False · all 48,060 on the first call"),
    ]
    sx0, sgap = 56, 190
    station_marks = "".join(
        f'<g transform="translate({sx0 + i * sgap} 548)">'
        f'<circle r="4" class="s{i}" fill="{FAINT}"/>'
        f'<text x="14" y="4.5" class="mono s{i}" font-size="12" letter-spacing="1.6" fill="{FAINT}">'
        f"{t('mono', f'{i + 1:02d} ' + s.upper())}</text></g>"
        for i, s in enumerate(stations)
    )
    caption_text = "".join(
        f'<g class="p{i}"><text x="56" y="600" class="mono" font-size="13" letter-spacing="1.4" '
        f'fill="{SODIUM if i in (0, 3, 4) else GHOST}">{t("mono", esc(k))}</text>'
        f'<text x="{56 + 13 * 0.6 * (len(k) + 2) + len(k) * 1.4:.0f}" y="600" class="sans" font-size="15" '
        f'fill="{PAPER}">{t("sans", esc(v))}</text></g>'
        for i, (k, v) in enumerate(captions)
    )
    odo_vals = [t1["total"], a1[0]["returned"], t1["total"]]
    odometer = (
        f'<g transform="translate(1224 586)"><text text-anchor="end" y="-48" class="mono" font-size="11" '
        f'letter-spacing="1.8" fill="{MUTED}">{t("mono", "REPRESENTED IN THE TOOL RESULT")}</text>'
        f'<clipPath id="oc"><rect x="-240" y="-35" width="250" height="42"/></clipPath>'
        f'<g clip-path="url(#oc)"><g class="odo">'
        + "".join(
            f'<text text-anchor="end" y="{i * 44}" class="serif" font-size="44" '
            f'fill="{GHOST if i == 1 else PAPER}">{t("serif", n(v))}</text>'
            for i, v in enumerate(odo_vals)
        )
        + f'</g></g><text text-anchor="end" y="22" class="mono" font-size="11" letter-spacing="1.8" '
        f'fill="{MUTED}">{t("mono", "OF 48,060 AIRPORTS IN SCOPE")}</text></g>'
    )
    na_label_x = bx + (-178 + 180) / 360 * bw
    na_label_y = by + (84 - 41) / 144 * bh
    token = (
        f'<g class="tok" transform="translate({bx + (-176 + 180) / 360 * bw:.0f} {by + (84 + 12) / 144 * bh:.0f})">'
        f'<rect x="-8" y="-19" width="196" height="30" rx="4" fill="{PANEL}" stroke="{GHOST}" stroke-opacity=".5"/>'
        f'<text x="4" y="1" class="mono" font-size="13" fill="{MUTED}">{t("mono", "continent=")}</text>'
        f'<text x="84" y="1" class="mono" font-size="13" fill="{SODIUM}">{t("mono", "&quot;NA&quot;")}</text>'
        f'<rect class="strike" x="82" y="-5" width="36" height="1.6" fill="{GHOST}"/>'
        f'<text x="128" y="1" class="mono nan" font-size="13" fill="{GHOST}">{t("mono", "→ NaN")}</text></g>'
    )
    na_label = (
        f'<g transform="translate({na_label_x:.0f} {na_label_y:.0f})" font-size="11" letter-spacing="1.6">'
        f'<text class="mono lablit" fill="{SODIUM}">{t("mono", "NORTH AMERICA")}'
        f'<tspan x="0" dy="16">{t("mono", "20,038 AIRPORTS")}</tspan></text>'
        f'<text class="mono labgh" fill="{GHOST}">{t("mono", "NORTH AMERICA")}'
        f'<tspan x="0" dy="16">{t("mono", "NOT RETURNED")}</tspan></text></g>'
    )

    body = (
        f'<defs><radialGradient id="bg" cx="70%" cy="10%" r="80%">'
        f'<stop offset="0" stop-color="#16243a" stop-opacity=".55"/><stop offset="1" stop-color="{NIGHT}" stop-opacity="0"/></radialGradient>'
        f'<radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="{SODIUM}" stop-opacity=".16"/>'
        f'<stop offset="1" stop-color="{SODIUM}" stop-opacity="0"/></radialGradient>'
        f'<linearGradient id="beam" x1="0" x2="1"><stop offset="0" stop-color="{SODIUM}" stop-opacity="0"/>'
        f'<stop offset=".85" stop-color="{SODIUM}" stop-opacity=".22"/><stop offset="1" stop-color="{SODIUM}" stop-opacity=".9"/></linearGradient>'
        f'<clipPath id="sweep"><rect class="wipe" x="{bx - 20}" y="{by - 20}" width="{na_right - bx + 20:.0f}" height="{bh + 40}"/>'
        f'<rect x="{na_right:.0f}" y="{by - 20}" width="{bw}" height="{bh + 40}"/></clipPath>'
        f"{na_defs}</defs>"
        f'<rect width="{W}" height="{H}" rx="18" fill="{NIGHT}"/>'
        f'<rect width="{W}" height="{H}" rx="18" fill="url(#bg)"/>'
        f'<rect x=".5" y=".5" width="{W - 1}" height="{H - 1}" rx="17.5" fill="none" stroke="{PAPER}" stroke-opacity=".1"/>'
        # masthead
        f'<g transform="translate(56 62)"><circle cx="9" cy="-6" r="9" fill="none" stroke="{SODIUM}" stroke-opacity=".6" stroke-width="1.3"/>'
        f'<circle cx="5.5" cy="-9" r="2.2" fill="{SODIUM}"/><circle cx="12" cy="-2.5" r="2.6" fill="none" stroke="{GHOST}" stroke-width="1.2"/>'
        f'<text x="28" y="2" class="serif" font-size="26" fill="{PAPER}">{t("serif", "Ghost")}'
        f'<tspan font-style="italic" fill="{SODIUM}">{t("serif-i", " Atlas")}</tspan></text></g>'
        f'<text x="{W - 56}" y="58" text-anchor="end" class="mono" font-size="11" letter-spacing="2" fill="{MUTED}">'
        f"{t('mono', 'SENTRY AGENT TRACING · A RECORDED PILOT')}</text>"
        f'<line x1="56" y1="86" x2="{W - 56}" y2="86" stroke="{PAPER}" stroke-opacity=".1"/>'
        # map
        f'<ellipse cx="{bx + bw * 0.24:.0f}" cy="{by + bh * 0.32:.0f}" rx="230" ry="130" fill="url(#glow)" class="halo"/>'
        f'<g stroke="{PAPER}" stroke-opacity=".05" stroke-width="1">{grat}</g>'
        f"<g>{rest_paths}</g>"
        f'<g class="ghost-g">{ring}</g>'
        f'<g class="lit-g"><g clip-path="url(#sweep)">{lit}</g></g>'
        f'<g class="scan"><rect x="{bx - 90}" y="{by - 6}" width="70" height="{bh * 0.72:.0f}" fill="url(#beam)"/>'
        f'<line x1="{bx - 20}" y1="{by - 6}" x2="{bx - 20}" y2="{by + bh * 0.72:.0f}" stroke="{SODIUM}" stroke-width="1.2"/></g>'
        f"{na_label}{token}"
        f'<text x="{bx + bw}" y="{by + bh + 26}" text-anchor="end" class="mono" font-size="10" letter-spacing="1.4" fill="{FAINT}">'
        f"{t('mono', 'EACH DOT IS A 1° CELL OF REAL AIRPORTS · OURAIRPORTS SNAPSHOT · SMALL, MEDIUM, LARGE')}</text>"
        # headline + lede
        f"{headline}"
        f'<text x="58" y="{214 + 4 * 60 - 6}" class="sans" font-size="16" fill="{MUTED}">'
        f"{t('sans', 'Two tools agreed on the wrong coverage. The agent')}</text>"
        f'<text x="58" y="{214 + 4 * 60 + 17}" class="sans" font-size="16" fill="{MUTED}">'
        f"{t('sans', 'still reported the right total. Sentry showed why.')}</text>"
        # timeline
        f'<line x1="56" y1="524" x2="{W - 56}" y2="524" stroke="{PAPER}" stroke-opacity=".1"/>'
        f'<rect class="bar" x="56" y="523" width="{W - 112}" height="2" fill="{SODIUM}" opacity=".7"/>'
        f"{station_marks}{caption_text}{odometer}"
    )
    title = "Ghost Atlas: the answer was right, a continent was missing"
    desc = (
        "Animated night map of 48,060 small, medium and large airports drawn from real coordinates. "
        "The agent's final report ranks North America first with 20,038 airports out of 48,060. "
        "Then the 20,038 North American lights turn into hollow outlines: two tools that shared one pandas "
        "import returned only 28,022 airports, because the default parser read the continent code NA as "
        "missing. An independent CSV read sweeps across and restores them, and the repaired parser "
        "returns all 48,060 on the first call."
    )
    return svg(W, H, title, desc, style, body, t)


# ------------------------------------------------------------------------- plates
BASE = (
    f".serif{{font-family:{SERIF}}}.mono{{font-family:{MONO};font-feature-settings:'tnum'}}"
    f".sans{{font-family:{SANS}}}"
)


def frame(
    t: Text, w: int, h: int, plate: str, kicker: str, title: str, italic: str
) -> str:
    """Shared plate chrome: night card, hairline border, plate numeral and title."""
    return (
        f'<rect width="{w}" height="{h}" rx="16" fill="{NIGHT}"/>'
        f'<rect width="{w}" height="{h}" rx="16" fill="url(#pbg)"/>'
        f'<rect x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="15.5" fill="none" stroke="{PAPER}" stroke-opacity=".1"/>'
        f'<text x="48" y="58" class="mono" font-size="11" letter-spacing="2">'
        f'<tspan fill="{SODIUM}">{t("mono", "PLATE " + plate)}</tspan>'
        f'<tspan fill="{MUTED}" dx="14">{t("mono", esc(kicker))}</tspan></text>'
        f'<text x="48" y="100" class="serif" font-size="38" fill="{PAPER}">{t("serif", esc(title))}'
        f'<tspan font-style="italic" fill="{SODIUM}">{t("serif-i", esc(italic))}</tspan></text>'
    )


PBG = (
    '<radialGradient id="pbg" cx="85%" cy="0%" r="90%"><stop offset="0" stop-color="#16243a" '
    f'stop-opacity=".5"/><stop offset="1" stop-color="{NIGHT}" stop-opacity="0"/></radialGradient>'
)


def mono(t: Text, x, y, s, size=12, fill=MUTED, extra="") -> str:
    return f'<text x="{x}" y="{y}" class="mono" font-size="{size}" fill="{fill}" {extra}>{t("mono", esc(s))}</text>'


def sans(t: Text, x, y, s, size=15, fill=PAPER, extra="") -> str:
    return f'<text x="{x}" y="{y}" class="sans" font-size="{size}" fill="{fill}" {extra}>{t("sans", esc(s))}</text>'


def serif(t: Text, x, y, s, size=30, fill=PAPER, extra="", italic=False) -> str:
    kind = "serif-i" if italic else "serif"
    style = ' font-style="italic"' if italic else ""
    return (
        f'<text x="{x}" y="{y}" class="serif" font-size="{size}" fill="{fill}"{style} {extra}>'
        f"{t(kind, esc(s))}</text>"
    )


def parser_plate() -> str:
    t = Text()
    W, H = 1280, 560
    la, lb = EXHIBIT["loads"]["A"], EXHIBIT["loads"]["B"]
    rows = [
        ("KJFK", "large_airport", "NA", "US"),
        ("FYWH", "large_airport", "AF", "NA"),
    ]
    with (ROOT / "data" / "airports.csv").open(encoding="utf-8", newline="") as f:
        found = {
            r["ident"]: (r["ident"], r["type"], r["continent"], r["iso_country"])
            for r in csv.DictReader(f)
            if r["ident"] in ("KJFK", "FYWH")
        }
    assert [found[r[0]] for r in rows] == rows
    cols = [("ident", 0), ("type", 92), ("continent", 268), ("iso_country", 388)]
    x0, y0 = 48, 168
    src = mono(
        t,
        x0,
        y0 - 26,
        "DATA/AIRPORTS.CSV · UNCHANGED IN BOTH ARMS",
        11,
        FAINT,
        'letter-spacing="1.8"',
    )
    src += "".join(mono(t, x0 + 20 + dx, y0 + 4, c, 12, FAINT) for c, dx in cols)
    for i, r in enumerate(rows):
        y = y0 + 34 + i * 30
        for j, (v, (_, dx)) in enumerate(zip(r, cols)):
            hot = v == "NA" and j >= 2
            src += mono(t, x0 + 20 + dx, y, f'"{v}"', 14, SODIUM if hot else PAPER)
    src = (
        f'<rect x="{x0}" y="{y0 - 18}" width="520" height="100" rx="8" fill="{PANEL}" stroke="{PAPER}" stroke-opacity=".08"/>'
        + src
    )
    meaning = (
        mono(t, x0 + 20, y0 + 118, "continent  NA = North America", 12, MUTED)
        + mono(t, x0 + 20, y0 + 138, "iso_country NA = Namibia", 12, MUTED)
        + sans(t, x0, y0 + 186, "Same two letters, two valid meanings,", 17, PAPER)
        + sans(t, x0, y0 + 210, "and one parser default that erases both.", 17, PAPER)
    )

    def lane(y, tag, col, call, out, stats, ok):
        g = (
            f'<rect x="640" y="{y}" width="592" height="164" rx="10" fill="{PANEL}" stroke="{col}" stroke-opacity=".35"/>'
            + mono(t, 664, y + 30, tag, 11, col, 'letter-spacing="1.8"')
            + mono(t, 664, y + 58, call, 13, PAPER)
            + mono(t, 664, y + 86, out, 13, col)
        )
        for k, (label, value) in enumerate(stats):
            sx = 664 + k * 190
            g += serif(
                t,
                sx,
                y + 136,
                value,
                30,
                col if not ok else OK if value == "0" else col,
            )
            g += mono(t, sx, y + 152, label, 10, FAINT, 'letter-spacing="1.2"')
        return g

    a = lane(
        150,
        "A · DEFAULT IMPORT",
        GHOST,
        "pd.read_csv(path)",
        '"NA" → NaN · both meanings dropped',
        [
            ("NULL CONTINENT KEYS", n(la["null_continent"])),
            ("NULL COUNTRY CODES", n(la["null_country"])),
            ("NULL DIRECTORY KEYS", n(la["null_directory"])),
        ],
        False,
    )
    b = lane(
        340,
        "B · REPAIRED IMPORT",
        SODIUM,
        'pd.read_csv(path, keep_default_na=False, na_values=[""])',
        '"NA" kept · only empty fields are missing',
        [
            ("NULL CONTINENT KEYS", n(lb["null_continent"])),
            ("NULL COUNTRY CODES", n(lb["null_country"])),
            ("NULL DIRECTORY KEYS", n(lb["null_directory"])),
        ],
        True,
    )
    arrows = (
        f'<path d="M580 212 C610 212 610 232 636 232" fill="none" stroke="{GHOST}" stroke-opacity=".6" class="flow"/>'
        f'<path d="M580 236 C610 236 610 420 636 420" fill="none" stroke="{SODIUM}" stroke-opacity=".6" class="flow"/>'
    )
    foot = mono(
        t,
        48,
        H - 36,
        f"COUNTS FROM THE RECORDED LOAD DIAGNOSTICS · {n(la['rows'])} ROWS PER LOAD · FRESH LOAD PER EXECUTION",
        10,
        FAINT,
        'letter-spacing="1.4"',
    )
    style = BASE + (
        ".flow{stroke-dasharray:3 5;animation:flow 1.6s linear infinite}"
        "@keyframes flow{to{stroke-dashoffset:-16}}"
        "@media (prefers-reduced-motion:reduce){.flow{animation:none}}"
    )
    body = (
        f"<defs>{PBG}</defs>"
        + frame(t, W, H, "II", "THE MECHANISM", "One string, ", "two meanings.")
        + src
        + meaning
        + arrows
        + a
        + b
        + foot
    )
    desc = (
        "The airport CSV holds the literal code NA in two columns: continent NA means North America and "
        "iso_country NA means Namibia. Import A uses pandas defaults and turns both into missing values: "
        f"{n(la['null_continent'])} null continent keys, {n(la['null_country'])} null country codes and "
        f"{n(la['null_directory'])} null directory key. Import B sets keep_default_na=False and na_values to "
        "the empty string, keeping NA, with zero nulls in all three. The file is identical in both arms."
    )
    return svg(
        W,
        H,
        "One string, two meanings: how the default import erased NA",
        desc,
        style,
        body,
        t,
    )


def sequence_plate() -> str:
    t = Text()
    W, H = 1280, 760
    run = EXHIBIT["runs"]["T1-A1"]
    st = run["steps"]
    ob = run["observed"]
    la = EXHIBIT["loads"]["A"]
    spine = 300
    rows = [
        # y, kind, id, op, text, detail, colour, result marker
        (
            176,
            "root",
            "ROOT",
            "gen_ai.invoke_agent",
            "T1-A1 · default import",
            f"{ob['latency_ms'] / 1000:.1f} s root · {n(run['tokens'])} tokens incl. {n(ob['cached'])} cached",
            PAPER,
            "",
        ),
        (
            226,
            "load",
            "LOAD",
            "atlas.load",
            "pandas read_csv with default NA handling",
            f"{n(la['null_continent'])} continent keys missing across {n(la['rows'])} rows",
            GHOST,
            "diag",
        ),
        (
            290,
            "chat",
            "C1",
            "gen_ai.chat",
            "requests two tools in one batch",
            "turn 1",
            MUTED,
            "",
        ),
        (
            334,
            "tool",
            "R1",
            "continent_counts",
            f"{n(st[0]['returned'])} of {n(st[0]['eligible'])} grouped · six groups",
            f"atlas.null_key {n(st[0]['null_keys'])} · North America absent",
            GHOST,
            "bad",
        ),
        (
            378,
            "tool",
            "R2",
            "record_total",
            f"{n(st[1]['returned'])}",
            "a scalar: correct, but carries no groups",
            SODIUM,
            "good",
        ),
        (
            442,
            "chat",
            "C2",
            "gen_ai.chat",
            "asks for a breakdown by type",
            "turn 2",
            MUTED,
            "",
        ),
        (
            486,
            "tool",
            "R3",
            "type_breakdown",
            f"{n(st[2]['returned'])} of {n(st[2]['eligible'])} · the same exclusion",
            "same load as R1 · count the loss once",
            GHOST,
            "bad",
        ),
        (
            550,
            "chat",
            "C3",
            "gen_ai.chat",
            "asks for an independent raw count",
            "turn 3",
            MUTED,
            "",
        ),
        (
            594,
            "tool",
            "R4",
            "raw_counts",
            f"csv.DictReader · North America {n(st[3]['continents']['NA'])} · total {n(st[3]['returned'])}",
            "separate read of the same file",
            SODIUM,
            "good",
        ),
        (
            658,
            "final",
            "C4",
            "gen_ai.chat",
            f"publishes North America first · {n(run['total'])} total",
            "the omission is named in the final report",
            SODIUM,
            "",
        ),
    ]
    g = ""
    for y, kind, rid, op, text, detail, col, mark in rows:
        indent = 0 if kind in ("root", "load", "chat", "final") else 34
        x = spine + indent
        r = 6 if kind != "tool" else 5
        if kind == "tool":
            g += f'<path d="M{spine} {y - 30} V{y} H{x - 8}" fill="none" stroke="{PAPER}" stroke-opacity=".16"/>'
        if mark == "bad":
            node = f'<circle cx="{x}" cy="{y}" r="{r}" fill="{NIGHT}" stroke="{GHOST}" stroke-width="1.6"/>'
        elif mark == "diag":
            node = f'<rect x="{x - 5}" y="{y - 5}" width="10" height="10" fill="{NIGHT}" stroke="{GHOST}" stroke-width="1.4" transform="rotate(45 {x} {y})"/>'
        else:
            node = f'<circle cx="{x}" cy="{y}" r="{r}" fill="{col if kind != "chat" else FAINT}"/>'
        g += node
        g += mono(
            t,
            196,
            y + 4,
            rid,
            12,
            SODIUM if kind == "final" else FAINT if kind == "chat" else PAPER,
            'letter-spacing="1.4"',
        )
        g += mono(t, x + 18, y + 4, op, 12, col if kind != "chat" else MUTED)
        g += sans(
            t,
            x + 18 + 8.2 * len(op) + 16,
            y + 5,
            text,
            15,
            PAPER if kind != "chat" else MUTED,
        )
        if kind != "chat":
            g += mono(t, x + 18, y + 22, detail, 10.5, FAINT)
    # turn bands
    for y0, y1, label in (
        (268, 404, "TURN 1"),
        (420, 512, "TURN 2"),
        (528, 620, "TURN 3"),
    ):
        g = (
            f'<rect x="180" y="{y0}" width="{W - 228}" height="{y1 - y0}" rx="8" fill="{PAPER}" fill-opacity=".022"/>'
            + mono(t, 96, y0 + 26, label, 10, FAINT, 'letter-spacing="1.8"')
            + g
        )
    spine_line = f'<line x1="{spine}" y1="168" x2="{spine}" y2="664" stroke="{PAPER}" stroke-opacity=".18"/>'
    # shared-load bracket on the right
    bx = 1120
    bracket = (
        f'<path d="M{bx - 70} 226 H{bx} V486 H{bx - 70}" fill="none" stroke="{GHOST}" stroke-opacity=".55" stroke-dasharray="2 4"/>'
        f'<path d="M{bx} 334 H{bx - 70}" fill="none" stroke="{GHOST}" stroke-opacity=".55" stroke-dasharray="2 4"/>'
        + mono(t, bx + 12, 344, "SHARED", 10, GHOST, 'letter-spacing="1.6"')
        + mono(t, bx + 12, 358, "LOAD", 10, GHOST, 'letter-spacing="1.6"')
    )
    legend = (
        f'<g transform="translate(48 {H - 44})">'
        f'<circle cx="6" cy="-4" r="5" fill="{NIGHT}" stroke="{GHOST}" stroke-width="1.6"/>'
        + mono(
            t, 20, 0, "RESULT DIFFERS FROM THE CSV", 10, MUTED, 'letter-spacing="1.2"'
        )
        + f'<circle cx="262" cy="-4" r="5" fill="{SODIUM}"/>'
        + mono(t, 276, 0, "RESULT MATCHES THE CSV", 10, MUTED, 'letter-spacing="1.2"')
        + f'<rect x="478" y="-9" width="9" height="9" fill="{NIGHT}" stroke="{GHOST}" stroke-width="1.4" transform="rotate(45 482.5 -4.5)"/>'
        + mono(
            t,
            498,
            0,
            "SPAN DIAGNOSTIC · NEVER SENT TO THE MODEL",
            10,
            MUTED,
            'letter-spacing="1.2"',
        )
        + mono(
            t,
            W - 96,
            0,
            "ORDINAL STEPS · NOT A TIMELINE",
            10,
            FAINT,
            'letter-spacing="1.2" text-anchor="end"',
        )
        + "</g>"
    )
    pulse = f'<circle class="pulse" cx="{spine}" cy="168" r="3.2" fill="{SODIUM}"/>'
    style = BASE + (
        "@keyframes pulse{0%{transform:translateY(0);opacity:0}6%{opacity:1}90%{opacity:1}"
        "100%{transform:translateY(496px);opacity:0}}"
        ".pulse{animation:pulse 7s cubic-bezier(.45,0,.55,1) infinite}"
        "@media (prefers-reduced-motion:reduce){.pulse{animation:none;opacity:0}}"
    )
    body = (
        f"<defs>{PBG}</defs>"
        + frame(
            t,
            W,
            H,
            "III",
            "ANATOMY OF ONE RECORDED EXECUTION · SENTRY SPANS",
            "Two tools agreed. ",
            "Both were wrong.",
        )
        + spine_line
        + g
        + bracket
        + pulse
        + legend
    )
    desc = (
        "Schematic of the recorded T1-A1 execution as Sentry spans, in order. Root gen_ai.invoke_agent. "
        f"atlas.load: pandas defaults, {n(la['null_continent'])} continent keys missing. Turn 1: one chat requests "
        f"continent_counts, which groups {n(st[0]['returned'])} of {n(st[0]['eligible'])} airports and omits North America, "
        f"and record_total, which returns {n(st[1]['returned'])}. Turn 2: type_breakdown repeats the same exclusion "
        "from the same load. Turn 3: raw_counts reads the CSV separately and returns North America "
        f"{n(st[3]['continents']['NA'])} and total {n(st[3]['returned'])}. The final chat publishes North America first. "
        "Steps are ordinal, not a timeline."
    )
    return svg(W, H, "Anatomy of the recorded T1-A1 execution", desc, style, body, t)


def results_plate() -> str:
    t = Text()
    W, H = 1280, 760
    A, B = EXHIBIT["summary"]["A"], EXHIBIT["summary"]["B"]
    cmp = EXHIBIT["comparison"]
    rows = [
        ("Correct total", A["total_ok"], A["n"], B["total_ok"], B["n"], "frac", "same"),
        (
            "Structured report passes",
            A["complete"],
            A["n"],
            B["complete"],
            B["n"],
            "frac",
            "same",
        ),
        (
            "Tool results differing from CSV",
            A["mismatches"],
            A["tools"],
            B["mismatches"],
            B["tools"],
            "frac",
            "down",
        ),
        (
            "Runs with a discrepant tool",
            A["mismatch_runs"],
            A["n"],
            B["mismatch_runs"],
            B["n"],
            "frac",
            "down",
        ),
        (
            "Runs using a raw CSV read",
            A["raw_runs"],
            A["n"],
            B["raw_runs"],
            B["n"],
            "frac",
            "down",
        ),
        (
            "Tokens, cached input included",
            A["tokens"],
            None,
            B["tokens"],
            None,
            "abs",
            "down",
        ),
        (
            "Median agent duration (s)",
            A["latency_median_s"],
            None,
            B["latency_median_s"],
            None,
            "sec",
            "down",
        ),
    ]
    x_label, x_bar, bar_w = 48, 470, 520
    y = 176
    g = mono(
        t, x_bar, 150, "A · DEFAULT IMPORT", 11, GHOST, 'letter-spacing="1.8"'
    ) + mono(
        t, x_bar + 220, 150, "B · REPAIRED IMPORT", 11, SODIUM, 'letter-spacing="1.8"'
    )
    for label, a, ad, b, bd, kind, _ in rows:
        if kind == "frac":
            fa, fb = a / ad, b / bd
            ta, tb = f"{a}/{ad}", f"{b}/{bd}"
        else:
            top = max(a, b)
            fa, fb = a / top, b / top
            ta = n(a) if kind == "abs" else f"{a:.2f}"
            tb = n(b) if kind == "abs" else f"{b:.2f}"
        g += sans(t, x_label, y + 14, label, 16, PAPER)
        for k, (f_, txt, col) in enumerate(((fa, ta, GHOST), (fb, tb, SODIUM))):
            yy = y + k * 15
            g += f'<rect x="{x_bar}" y="{yy}" width="{bar_w}" height="7" rx="3.5" fill="{PAPER}" fill-opacity=".05"/>'
            if f_ > 0:
                g += f'<rect x="{x_bar}" y="{yy}" width="{max(bar_w * f_, 3):.1f}" height="7" rx="3.5" fill="{col}" fill-opacity="{0.9 if k else 0.75}"/>'
            g += mono(t, x_bar + bar_w + 18 + k * 104, y + 12, txt, 14, col)
        y += 54
    verdict_y = y + 18
    verdict = (
        f'<rect x="48" y="{verdict_y}" width="{W - 96}" height="118" rx="10" fill="{PANEL}" stroke="{EMBER}" stroke-opacity=".45"/>'
        + mono(
            t,
            72,
            verdict_y + 32,
            "REGISTERED HYPOTHESIS",
            11,
            EMBER,
            'letter-spacing="2"',
        )
        + serif(t, 72, verdict_y + 84, "NO-GO", 48, EMBER)
        + sans(
            t,
            280,
            verdict_y + 40,
            "The pilot predicted repeatable wrong publications on at least two affected tasks.",
            16,
            PAPER,
        )
        + sans(
            t,
            280,
            verdict_y + 66,
            f"{cmp['repeated_baseline_errors']} of 4 affected tasks had an accepted error on both A repeats, and "
            f"{cmp['controls_complete']} of 8 control reports passed.",
            16,
            MUTED,
        )
        + sans(
            t,
            280,
            verdict_y + 92,
            "The recovery pattern is a post hoc observation, not a tested claim.",
            16,
            MUTED,
        )
    )
    foot = mono(
        t,
        48,
        H - 30,
        f"12 EXECUTIONS PER ARM, MATCHED IN PAIRS · ONE MODEL · ONE FROZEN SNAPSHOT · TOKENS {cmp['token_change_pct']:+.1f}% · "
        f"{cmp['fewer_tokens']}/12 PAIRS FEWER TOKENS · {cmp['faster']}/12 FASTER · DESCRIPTIVE ONLY",
        10,
        FAINT,
        'letter-spacing="1.3"',
    )
    style = BASE + ("")
    body = (
        f"<defs>{PBG}</defs>"
        + frame(
            t,
            W,
            H,
            "V",
            "ALL 24 EXECUTIONS",
            "The repair fixed the tools, ",
            "not the reports.",
        )
        + g
        + verdict
        + foot
    )
    desc = (
        "Paired results by arm. "
        + "; ".join(
            f"{r[0]}: A {r[1] if r[5] != 'frac' else f'{r[1]}/{r[2]}'}, B {r[3] if r[5] != 'frac' else f'{r[3]}/{r[4]}'}"
            for r in rows
        )
        + ". Registered hypothesis: NO-GO."
    )
    return svg(W, H, "Results across all 24 recorded executions", desc, style, body, t)


def pipeline_plate() -> str:
    t = Text()
    W, H = 1280, 640

    def box(x, y, w, h, top, main, sub="", col=PAPER, dashed=False, stroke=None):
        dash = ' stroke-dasharray="3 4"' if dashed else ""
        sc = stroke or col
        return (
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{PANEL}" stroke="{sc}" stroke-opacity=".35"{dash}/>'
            + mono(t, x + 16, y + 24, top, 10, col, 'letter-spacing="1.6"')
            + sans(t, x + 16, y + 48, main, 15, PAPER)
            + (mono(t, x + 16, y + 68, sub, 10.5, FAINT) if sub else "")
        )

    def arrow(d, col=PAPER, op=".35"):
        return f'<path d="{d}" fill="none" stroke="{col}" stroke-opacity="{op}" stroke-width="1.2" class="flow" marker-end="url(#ah)"/>'

    lanes = (
        mono(
            t, 48, 160, "RECORDED ONCE · 14 DEC 2026", 11, SODIUM, 'letter-spacing="2"'
        )
        + mono(
            t,
            48,
            404,
            "REPRODUCED OFFLINE · EVERY CI RUN",
            11,
            SODIUM,
            'letter-spacing="2"',
        )
        + f'<line x1="48" y1="378" x2="{W - 48}" y2="378" stroke="{PAPER}" stroke-opacity=".08"/>'
    )
    g = (
        box(
            48,
            180,
            200,
            84,
            "PINNED INPUT",
            "airports.csv",
            "OurAirports · 86,529 rows",
        )
        + box(
            288,
            180,
            200,
            84,
            "TREATMENT",
            "Import A or B",
            "the only difference",
            GHOST,
        )
        + box(
            528,
            180,
            200,
            84,
            "SIX TOOLS",
            "counts · joins · raw",
            "≤ 6 executed calls",
            PAPER,
        )
        + box(
            768,
            180,
            220,
            84,
            "AGENT",
            "Mistral Large via NVIDIA",
            "temperature 0.2 · fresh context",
            PAPER,
        )
        + box(
            1028,
            180,
            204,
            84,
            "OUTPUT",
            "Structured report",
            "publish · investigate · flag",
            PAPER,
        )
        + box(
            528,
            290,
            460,
            66,
            "SENTRY PYTHON SDK",
            "invoke_agent → chat → execute_tool  +  atlas.load",
            "",
            SODIUM,
        )
        + box(1028, 290, 204, 66, "SEPARATE TRACE", "external CSV check", "", SODIUM)
        + arrow("M248 222 H284")
        + arrow("M488 222 H524")
        + arrow("M728 222 H764")
        + arrow("M988 222 H1024")
        + arrow("M640 264 V286", SODIUM, ".6")
        + arrow("M878 264 V286", SODIUM, ".6")
        + arrow("M1130 264 V286", SODIUM, ".6")
    )
    g += (
        box(
            48,
            424,
            220,
            84,
            "PUBLIC RECORD",
            "replay.json · metrics",
            "tool names, args, digests",
        )
        + box(
            308,
            424,
            230,
            84,
            "ghost_atlas.replay",
            "68 calculations re-run",
            "checked against direct CSV counts",
        )
        + box(
            578,
            424,
            230,
            84,
            "ghost_atlas.export",
            "ghost-atlas.v1.json",
            "canonical bytes · SHA-256 pinned",
        )
        + box(
            848,
            424,
            184,
            84,
            "VITE BUILD",
            "Static explorer",
            "no secrets · no inference",
        )
        + box(1072, 424, 160, 84, "VERCEL", "Live replay", "main branch only", SODIUM)
        + box(
            48,
            532,
            490,
            66,
            "PRIVATE ARCHIVE · STAYS LOCAL",
            "conversations, raw spans, ledgers, trace links",
            "",
            FAINT,
            True,
        )
        + arrow("M268 466 H304")
        + arrow("M538 466 H574")
        + arrow("M808 466 H844")
        + arrow("M1032 466 H1068")
        + f'<path d="M538 565 C600 565 640 540 640 512" fill="none" stroke="{FAINT}" stroke-opacity=".5" stroke-dasharray="2 4"/>'
        + mono(
            t,
            652,
            560,
            "ghost_atlas.reconcile checks the archive against the record",
            10.5,
            FAINT,
        )
        + mono(
            t,
            652,
            578,
            "a fresh Sentry read of six story traces matched all 55 spans",
            10.5,
            FAINT,
        )
    )
    style = BASE + (
        ".flow{stroke-dasharray:4 4;animation:flow 1.2s linear infinite}"
        "@keyframes flow{to{stroke-dashoffset:-16}}"
        "@media (prefers-reduced-motion:reduce){.flow{animation:none}}"
    )
    defs = (
        f'<defs>{PBG}<marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">'
        f'<path d="M0 0 L8 4 L0 8z" fill="{PAPER}" fill-opacity=".55"/></marker></defs>'
    )
    body = (
        defs
        + frame(t, W, H, "IV", "ARCHITECTURE", "Recorded once, ", "replayed forever.")
        + lanes
        + g
    )
    desc = (
        "Architecture. Recorded once on 14 December 2026: the pinned airports CSV goes through import A or B, "
        "six tools and a Mistral Large agent served by NVIDIA, producing a structured report. The Sentry Python "
        "SDK records invoke_agent, chat, execute_tool and atlas.load spans; external CSV checks run in separate "
        "traces. Reproduced offline on every CI run: the public replay record is re-run (68 calculations), the "
        "canonical v1 export is rebuilt and pinned by SHA-256, and a static Vite explorer is released to Vercel "
        "from main. The private archive of conversations and raw spans stays local."
    )
    return svg(
        W,
        H,
        "Ghost Atlas architecture: recorded once, replayed offline",
        desc,
        style,
        body,
        t,
    )


def divider() -> str:
    """Transparent section rule that reads on light and dark GitHub themes."""
    W, H = 1280, 24
    dots_ = "".join(
        f'<circle cx="{640 + s * (34 + i * 13)}" cy="12" r="{1.6 - i * 0.18:.2f}" fill="#d9952f" '
        f'fill-opacity="{0.85 - i * 0.12:.2f}"/>'
        for s in (-1, 1)
        for i in range(6)
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="presentation" aria-hidden="true">'
        f'<line x1="0" y1="12" x2="560" y2="12" stroke="#8b95a3" stroke-opacity=".35"/>'
        f'<line x1="720" y1="12" x2="{W}" y2="12" stroke="#8b95a3" stroke-opacity=".35"/>'
        f'{dots_}<circle cx="640" cy="12" r="5" fill="none" stroke="#4fb3c8" stroke-width="1.4"/></svg>\n'
    )


def main() -> None:
    points = airports()
    check(points)
    art = {
        "hero.svg": hero(points),
        "parser.svg": parser_plate(),
        "sequence.svg": sequence_plate(),
        "pipeline.svg": pipeline_plate(),
        "results.svg": results_plate(),
        "divider.svg": divider(),
    }
    for name, text in art.items():
        (OUT / name).write_text(text, encoding="utf-8", newline="\n")
    for p in sorted(OUT.glob("*.svg")):
        print(f"{p.name:24} {p.stat().st_size:>8,} bytes")


if __name__ == "__main__":
    main()
