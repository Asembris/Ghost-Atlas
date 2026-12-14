import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "playwright-core";
import { headersFor } from "../scripts/output.mjs";
import { production } from "../scripts/smoke.mjs";

const data = JSON.parse(readFileSync("../exports/ghost-atlas.v1.json", "utf8"));
const live = process.argv.includes("--production");
const origin = live ? production : "http://127.0.0.1:4319";
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : "chrome",
  headless: true,
});
const errors = [];
const external = [];
const n = new Intl.NumberFormat("en-US").format;

// CI stays offline. The opt-in production audit allows only the public site and its assets.
async function open(width, mode = "normal", motion = "reduce") {
  const context = await browser.newContext({
    viewport: { width, height: 850 },
    reducedMotion: motion,
    serviceWorkers: "block",
  });
  const chunks = [];
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== "GET" || url.search) {
      external.push(url.host);
      return route.abort();
    }
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!/^\/(index\.html|assets\/[\w.-]+)$/.test(path)) {
      external.push(path);
      return route.abort();
    }
    if (/\/scene-[\w-]+\.js$/.test(path)) {
      chunks.push(path);
      if (mode === "missing-scene") return route.abort();
      if (mode === "pending-scene") await gate;
    }
    if (path.endsWith(".bin")) {
      reads++;
      if (reads === 1 && mode === "delayed") await gate;
      if (reads === 1 && mode === "damaged") return route.fulfill({ body: "invalid" });
    }
    if (live) return route.continue();
    return route.fulfill({ path: `dist${path}`, headers: headersFor(path) });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(live ? 15000 : 6000);
  if (mode === "uninterrupted")
    await page.addInitScript(() => {
      window.beats = [];
      new MutationObserver(() => {
        const beat = document.querySelector(".opening")?.dataset.beat;
        if (beat && beat !== "loading" && beat !== window.beats.at(-1)) window.beats.push(beat);
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-beat"] });
    });
  if (mode === "pending-scene")
    await page.addInitScript(() => {
      sessionStorage.setItem("ghost-atlas:opening", "1");
      window.draws = 0;
      const proto = WebGL2RenderingContext.prototype;
      const draw = proto.drawArrays;
      proto.drawArrays = function (...args) {
        window.draws++;
        return draw.apply(this, args);
      };
    });
  if (mode === "no-webgl")
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(type) ? null : get.call(this, type, ...rest);
      };
    });
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.locator(".primary").waitFor();
  return { context, page, release, reads: () => reads, chunks };
}

async function accessibility(page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  assert.deepEqual(
    result.violations.map((v) => [v.id, v.nodes.map((node) => node.target)]),
    [],
  );
}
async function fits(page) {
  assert.equal(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("dialog[open]")].every((d) => d.scrollWidth <= d.clientWidth),
    ),
    true,
  );
}

async function guide(width) {
  const { context, page, reads, chunks } = await open(width);
  assert.equal(await page.locator(".opening").count(), 0);
  const ready = page.locator("main canvas[data-state=ready]");
  await ready.waitFor();
  // Compare the highlighted region, allowing raster antialiasing across redraws.
  const highlight = () =>
    ready.evaluate((c) => {
      const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let gold = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 200 && pixels[i + 2] < 150) gold++;
      return gold;
    });
  const initial = await highlight();
  assert.ok(initial > 0);
  // Click a rendered point without assuming a particular viewport or airport.
  const point = await ready.evaluate((canvas) => {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 200 && pixels[i + 2] < 150) {
        return { x: (i / 4) % canvas.width, y: Math.floor(i / 4 / canvas.width) };
      }
    }
  });
  assert.ok(point);
  await ready.click({ position: point });
  const north = page.getByRole("button", { name: "North America", exact: true });
  assert.equal(await north.getAttribute("aria-pressed"), "true");
  await north.click();
  assert.match(await page.locator("main").ariaSnapshot(), /How did 20,038 airports disappear/);
  assert.ok(
    await page
      .locator(".primary")
      .evaluate((el) => el.getBoundingClientRect().bottom < innerHeight),
  );
  const stages = page.locator("nav button");
  for (let i = 0; i < 6; i++) {
    if (i) await page.locator(".primary").click();
    if (i) await page.locator("h1:focus").waitFor();
    assert.equal(await stages.nth(i).getAttribute("aria-current"), "step");
    if (i !== 5) await ready.waitFor();
    if (i === 1) {
      assert.equal(await highlight(), 0);
      assert.match(await page.locator(".geotable").innerText(), /Absent/);
      await page.getByRole("button", { name: "Final report", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("canvas")?.dataset.state === "ready");
      assert.ok(Math.abs((await highlight()) - initial) < initial * 0.02);
    }
    if (i === 3) assert.ok(Math.abs((await highlight()) - initial) < initial * 0.02);
    if (i === 4) {
      await page.getByRole("button", { name: "A · Default R1" }).click();
      assert.match(await page.locator(".legend").innerText(), /20,038 missing/);
      await page.getByRole("button", { name: "B · Repaired R1" }).click();
    }
    if (i === 5) assert.equal(await page.locator(".results tbody tr").count(), 12);
    await fits(page);
    if (width === 390 || width === 1440) await accessibility(page);
  }
  await page.locator(".primary").click();
  await stages.nth(2).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator("h1:focus").waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Back");
  await page.keyboard.press("Enter");
  await page.locator("h1:focus").waitFor();
  await ready.waitFor();
  const region = page.getByRole("button", { name: "Europe", exact: true });
  await region.focus();
  await page.keyboard.press("Space");
  assert.equal(await region.getAttribute("aria-pressed"), "true");
  await region.click();
  const story = page.locator(".cards button").nth(2);
  await story.click();
  const dlg = page.getByRole("dialog");
  await dlg.locator(".timeline button").nth(1).click();
  await dlg.locator("canvas[data-state=ready]").waitFor();
  assert.match(await dlg.locator(".layers").innerText(), /303 matches on null keys/);
  if (width <= 880) {
    await dlg.locator(".detail:focus").waitFor();
    await dlg.getByRole("button", { name: "Back to calls" }).click();
    await dlg.locator(".timeline button:focus").waitFor();
  }
  await fits(page);
  if (width === 390 || width === 1440) await accessibility(page);
  await page.keyboard.press("Escape");
  await dlg.waitFor({ state: "hidden" });
  assert.ok(await story.evaluate((b) => document.activeElement === b));
  // The colophon globe reuses the cached layer and paints statically without motion.
  await stages.last().click();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.locator(".colophon-globe[data-mode=still]").waitFor();
  await page.getByRole("button", { name: /Back to the question/ }).click();
  await page.locator("h1:focus").waitFor();
  assert.equal(await stages.first().getAttribute("aria-current"), "step");
  assert.match(await page.locator("h1").innerText(), /20,038/);
  await fits(page);
  assert.equal(reads(), 1);
  assert.deepEqual(chunks, []);
  await context.close();
  console.log(width, "px · guide, keyboard, map, dialog and reflow passed");
}

async function explore(width) {
  const { context, page } = await open(width);
  await page.locator(".trace-link").click();
  const dialog = page.getByRole("dialog");
  let calls = 0;
  for (const p of data.pairs) {
    await dialog.locator("select").selectOption(p.baseline);
    const a = data.runs[p.baseline];
    const b = data.runs[p.repaired];
    const tokens = b.tokens - a.tokens;
    const seconds = (b.observed.latency_ms - a.observed.latency_ms) / 1000;
    const sign = (value) => (value > 0 ? "+" : value < 0 ? "−" : "");
    const comparison = await dialog.locator(".comparison").textContent();
    assert.ok(comparison.includes(`${sign(tokens)}${n(Math.abs(tokens))} tokens`));
    assert.ok(comparison.includes(`${sign(seconds)}${Math.abs(seconds).toFixed(2)} s`));
    for (const arm of ["baseline", "repaired"]) {
      await dialog.getByRole("button", { name: new RegExp(p[arm]) }).click();
      const run = data.runs[p[arm]];
      const buttons = dialog.locator(".timeline button");
      assert.equal(await buttons.count(), run.steps.length + 1);
      for (const [index, step] of run.steps.entries()) {
        await buttons.nth(index).click();
        await dialog.locator("canvas[data-state=ready]").waitFor();
        const layer = await dialog.locator(".layers").innerText();
        assert.ok(layer.includes(`${n(step.returned)} of ${n(step.eligible)}`));
        assert.equal(layer.includes("Scalar only"), step.continents === null);
        assert.equal(layer.includes("Shared import"), step.source === "shared");
        assert.ok(layer.includes(`${n(step.missing)} missing`));
        assert.ok(layer.includes(step.matches_csv ? "Matches CSV" : "Differs from CSV"));
        const visible = await dialog.locator(".layers > div").first().textContent();
        if (step.continents) {
          const groups = Object.entries(step.continents)
            .map(([code, count]) => `${code} ${n(count)}`)
            .join(" · ");
          assert.ok(visible.includes(groups));
        } else {
          assert.ok(visible.includes(n(step.returned)));
        }
        assert.ok(
          (await dialog.locator(".map-title").innerText()).includes(
            `${n(step.continents ? step.returned : step.eligible)} / ${n(step.eligible)}`,
          ),
        );
        calls++;
      }
      await buttons.last().click();
      const report = await dialog.locator(".report").textContent();
      assert.ok(report.includes(`Total ${n(run.total)} ·`));
      const ranking = run.ranking.map(({ label, count }) => `${label} ${n(count)}`).join(", ");
      assert.ok(report.includes(`Submitted ranking · ${ranking || "Empty ranking"}`));
      assert.equal(
        report.includes("Publication recommended despite a substantive error."),
        run.accepted_wrong,
      );
      assert.match(
        await dialog.locator(".report").innerText(),
        run.structured_complete ? /Structured pass/ : /Incomplete report/,
      );
      await fits(page);
    }
  }
  assert.equal(calls, data.summary.all.tools);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator(".cards button").nth(1).click();
  assert.match(await dialog.locator(".comparison").innerText(), /\+47.45 s/);
  await dialog.getByRole("button", { name: /Repaired · T3-B2/ }).click();
  assert.match(await dialog.locator(".inspector").innerText(), /86,529 of 86,529/);
  await context.close();
  console.log(
    width,
    "px ·",
    data.pairs.length,
    "pairs ·",
    calls,
    "tool inspections and all reports passed",
  );
}

async function failures() {
  for (const mode of ["delayed", "damaged"]) {
    const { context, page, release } = await open(360, mode);
    if (mode === "delayed") {
      await page.getByText(/Loading local coordinates/).waitFor();
      await page.locator(".primary").click();
      assert.match(await page.locator(".geotable").innerText(), /Absent/);
      release();
    } else {
      await page.getByText(/Map unavailable/).waitFor();
      assert.match(await page.locator(".geotable").innerText(), /20,038/);
      await page.getByRole("button", { name: "Retry map" }).click();
    }
    await page.locator("canvas[data-state=ready]").waitFor();
    await page.setViewportSize({ width: 980, height: 820 });
    await page.waitForFunction(() => document.querySelector("canvas").width > 400);
    await page.evaluate(() => {
      document.documentElement.style.zoom = "2";
    });
    await fits(page);
    assert.ok(
      await page
        .locator("main")
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length === 1),
    );
    await page.locator(".cards button").first().click();
    await fits(page);
    await context.close();
  }
  console.log("Delayed and damaged layers, retry, resize and 200% zoom passed");
}

async function interruptions() {
  const { context, page } = await open(1280, "no-webgl", "no-preference");
  await page.evaluate(() => {
    window.paints = 0;
    const original = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.closest("main")) window.paints++;
      return original.apply(this, args);
    };
  });
  const stops = page.locator("nav button");
  await stops.nth(1).click();
  await page.waitForFunction(() => window.paints > 3);
  await stops.nth(4).click();
  await page.setViewportSize({ width: 740, height: 800 });
  await stops.nth(3).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('nav[data-flying="false"]').waitFor();
  assert.equal(await page.locator(".stop").nth(3).getAttribute("data-state"), "current");
  const canvas = page.locator("main canvas[data-state=ready]");
  await canvas.waitFor();
  await page.getByRole("button", { name: /R1 · Continent/ }).click();
  await canvas.waitFor();
  assert.match(await page.locator(".legend").innerText(), /20,038 missing/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    const stops = document.querySelectorAll("nav button");
    stops[5].click();
    stops[3].click();
  });
  await page.locator('nav[data-flying="false"]').waitFor();
  assert.equal(await stops.nth(3).getAttribute("aria-current"), "step");
  await context.close();
  console.log("Interrupted map, route reversal, resize and motion changes passed");
}

async function loseContext(canvas) {
  await canvas.evaluate((node) => {
    const extension = node.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    if (extension) extension.loseContext();
    else node.dispatchEvent(new Event("webglcontextlost"));
  });
}

async function lifecycle() {
  const { page, context, release } = await open(1150, "pending-scene", "no-preference");
  const globe = page.locator(".colophon-globe");
  await page.locator("main canvas[data-state=ready]").waitFor();
  await Promise.all([page.waitForRequest(/\/scene-[\w-]+\.js$/), globe.scrollIntoViewIfNeeded()]);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(
    () => document.querySelector(".colophon-globe").getBoundingClientRect().top > innerHeight,
  );
  release();
  await page.locator('.colophon-globe[data-mode="live"]').waitFor();
  const draws = () => page.evaluate(() => window.draws);
  const before = await draws();
  await page.waitForTimeout(250);
  assert.equal(await draws(), before);
  await globe.scrollIntoViewIfNeeded();
  await page.waitForFunction((n) => window.draws > n, before);
  await globe.getByRole("button", { name: "Pause rotation" }).click();
  await page.waitForTimeout(120);
  const paused = await draws();
  await page.waitForTimeout(200);
  assert.equal(await draws(), paused);
  await globe.getByRole("button", { name: "Turn globe left" }).press("Enter");
  assert.ok((await draws()) > paused);
  await globe.getByRole("button", { name: "Resume rotation" }).click();
  await loseContext(globe.locator("canvas"));
  await page.locator(".colophon-globe[data-mode=still]").waitFor();
  await context.close();
  for (const action of ["keyboard", "lost", "reduced", "missing-scene"]) {
    const { context, page } = await open(1024, action, "no-preference");
    if (action !== "missing-scene") {
      await page.locator(".opening:not([data-beat=loading])").waitFor();
      if (action === "keyboard") {
        await page.keyboard.press("Tab");
        await page.locator(".skip-opening:focus").waitFor();
        await page.keyboard.press("Enter");
      }
      if (action === "lost") await loseContext(page.locator(".opening canvas"));
      if (action === "reduced") await page.emulateMedia({ reducedMotion: "reduce" });
    }
    await page.locator(".opening").waitFor({ state: "detached" });
    assert.equal(await page.locator(".shell").getAttribute("inert"), null);
    await page.locator(".primary").click();
    await page.locator("h1:focus").waitFor();
    if (action === "missing-scene" || action === "reduced") {
      await page.locator(".colophon-globe").scrollIntoViewIfNeeded();
      await page.locator(".colophon-globe[data-mode=still]").waitFor();
    }
    await context.close();
  }
  console.log(
    "Delayed globe, offscreen pause, keyboard controls, lost contexts, motion and missing scene passed",
  );
}

// Record the actual sequence from navigation onward. The skip tests can then
// interrupt any rendered frame without racing a specific short caption.
async function playback() {
  const { page, context } = await open(720, "uninterrupted", "no-preference");
  await page.waitForFunction(() => window.beats.includes("3"), undefined, { timeout: 15000 });
  await page.setViewportSize({ width: 920, height: 680 });
  await page.locator(".opening").waitFor({ state: "detached" });
  assert.deepEqual(await page.evaluate(() => window.beats), ["0", "1", "2", "3"]);
  assert.equal(await page.locator(".shell").getAttribute("inert"), null);
  await page.locator(".primary").click();
  await page.locator("h1:focus").waitFor();
  await context.close();
  console.log("All opening captions, resize and automatic handoff passed");
}

// The opening is optional, skippable and never required by the evidence.
async function cinematic() {
  // Probe on a blank page so the check never depends on the app to learn the capability.
  const probe = await browser.newContext();
  const webgl = await (await probe.newPage()).evaluate(() =>
    Boolean(
      document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }),
    ),
  );
  await probe.close();
  if (webgl) {
    await playback();
    await lifecycle();
  }
  if (!webgl) console.log("No hardware WebGL 2 here · verifying the fallback path only");
  for (const width of webgl ? [390, 1440] : []) {
    const { context, page, chunks, reads } = await open(width, "normal", "no-preference");
    const intro = page.locator(".opening");
    await intro.waitFor();
    assert.equal(await page.locator(".shell").getAttribute("inert"), "");
    await page.locator(".opening:focus").waitFor();
    await intro.getByRole("button", { name: "Skip opening" }).waitFor({ state: "attached" });
    await intro.locator("canvas").waitFor();
    await page.locator(".opening:not([data-beat=loading])").waitFor();
    if (width === 390) {
      // A tap anywhere leaves at once. Focus starts where a fresh load would.
      await intro.click({ position: { x: 40, y: 400 } });
      await intro.waitFor({ state: "detached" });
    } else {
      await page.keyboard.press("Escape");
      await intro.waitFor({ state: "detached" });
      await page.locator("h1:focus").waitFor();
    }
    assert.equal(await page.locator(".shell").getAttribute("inert"), null);
    assert.equal(chunks.length, 1);
    // Map transitions settle on exactly the reduced-motion frame.
    await page.locator("main canvas[data-state=ready]").waitFor();
    await page.waitForTimeout(1400);
    await page.locator(".primary").click();
    await page.waitForTimeout(1400);
    assert.match(await page.locator(".geotable").innerText(), /Absent/);
    assert.equal(
      await page.locator("main canvas").evaluate((c) => {
        const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let gold = 0;
        for (let i = 0; i < pixels.length; i += 4)
          if (pixels[i] > 200 && pixels[i + 2] < 150) gold++;
        return gold;
      }),
      0,
    );
    // The colophon globe shares the lazy chunk and turns under a drag.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const globe = page.locator(".colophon-globe[data-mode=live] canvas");
    await globe.waitFor();
    const box = await globe.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
    }
    assert.equal(chunks.length, 1);
    // A reload in the same session goes straight to the investigation.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".primary").waitFor();
    assert.equal(await intro.count(), 0);
    assert.ok(reads() >= 1);
    await fits(page);
    await context.close();
  }
  const { context, page, chunks } = await open(1280, "no-webgl", "no-preference");
  assert.equal(await page.locator(".opening").count(), 0);
  await page.locator(".primary").click();
  await page.locator("h1:focus").waitFor();
  assert.deepEqual(chunks, []);
  await context.close();
  console.log(
    webgl
      ? "Opening key and tap exits, focus return, lazy chunk and WebGL fallback passed"
      : "WebGL fallback passed · opening not exercised",
  );
}

try {
  await cinematic();
  await interruptions();
  for (const width of [320, 390, 768, 900, 1440]) await guide(width);
  for (const width of [375, 1280]) await explore(width);
  await failures();
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log("No external requests or page errors");
} finally {
  await browser.close();
}
