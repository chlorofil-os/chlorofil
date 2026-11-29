/**
 * Recording for local e2e runs: loaded by worker.mjs before the suite when recording is on
 * (setup.mjs). Patches `chromium.launch` of `@playwright/test` in the suite's process so
 * every browser context records video into `$E2E_RECORD_DIR/video/` (unless the suite set its own
 * `recordVideo`), renamed `NNN.webm` in the order the contexts close so setup.mjs can join them,
 * and every page still open when its context closes gets a final full-page screenshot
 * `$E2E_RECORD_DIR/final-NN.png`. Changes nothing a suite asserts on.
 */
import { mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const dir = process.env.E2E_RECORD_DIR;

/** Final screenshots taken so far in this process (file name counter). */
let shots = 0;

/** Videos finished so far in this process (file name counter). */
let clips = 0;

/**
 * `options` with `recordVideo` into the record dir, sized like the viewport, unless already set.
 */
function withVideo(options = {}) {
  if (options.recordVideo) return options;
  const size = options.viewport ?? { width: 1280, height: 720 };
  return { ...options, recordVideo: { dir: join(dir, "video"), size } };
}

/**
 * Wraps `context.close` so open pages are screenshotted first and their videos (ours, in the
 * record dir) are renamed in close order once written; returns the context.
 */
function withFinalShots(context) {
  const close = context.close.bind(context);
  context.close = async (...args) => {
    const videos = [];
    for (const page of context.pages()) {
      const file = join(dir, `final-${String(++shots).padStart(2, "0")}.png`);
      await page.screenshot({ path: file, fullPage: true, timeout: 5000 }).catch(() => {});
      if (page.video()) videos.push(page.video());
    }
    const result = await close(...args);
    for (const video of videos) {
      const path = await video.path().catch(() => null);
      if (!path?.startsWith(join(dir, "video"))) continue;
      try {
        renameSync(path, join(dir, "video", `${String(++clips).padStart(3, "0")}.webm`));
      } catch {
        continue;
      }
    }
    return result;
  };
  return context;
}

if (dir) {
  mkdirSync(join(dir, "video"), { recursive: true });
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...args) => {
    const browser = await launch(...args);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (options) => withFinalShots(await newContext(withVideo(options)));
    browser.newPage = async (options) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const closePage = page.close.bind(page);
      page.close = async (...a) => {
        await closePage(...a);
        await context.close();
      };
      return page;
    };
    const closeBrowser = browser.close.bind(browser);
    browser.close = async (...a) => {
      for (const context of browser.contexts()) await context.close().catch(() => {});
      return closeBrowser(...a);
    };
    return browser;
  };
}
