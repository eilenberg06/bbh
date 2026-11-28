/* eslint-disable @typescript-eslint/no-require-imports */
// Drives the UI: submit URL(s), watch progress, screenshot progress + board.
// Usage: node scripts/e2e.js <url> [guidelineUrl] <outPrefix>
const { chromium } = require("playwright");
(async () => {
  const [url, guide, out] = process.argv.length > 4 ? process.argv.slice(2) : [process.argv[2], "", process.argv[3]];
  let b;
  try { b = await chromium.launch(); } catch { b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); }
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto("http://localhost:3000/");
  await p.screenshot({ path: out + "-start.png" });
  await p.getByPlaceholder("telli.com", { exact: true }).fill(url);
  if (guide) await p.getByPlaceholder("brand.telli.com", { exact: true }).fill(guide);
  const t0 = Date.now();
  await p.getByRole("button", { name: "Capture brand" }).click();
  await p.waitForURL(/\/runs\//);
  await p.waitForTimeout(12000);
  await p.screenshot({ path: out + "-progress.png" });
  await p.waitForSelector("main.board", { timeout: 170000 });
  console.log("board after", ((Date.now() - t0) / 1000).toFixed(1), "s", p.url());
  await p.waitForTimeout(2500);
  await p.screenshot({ path: out + "-board.png" });
  await p.screenshot({ path: out + "-board@2x.png", scale: "device" });
  // open evidence for first colour
  await p.locator("section:has-text('Colour') li button").first().click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + "-evidence.png" });
  console.log("errors", errors.slice(0, 5));
  await b.close();
})();
