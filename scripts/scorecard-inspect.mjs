// Runs the vendored canvas inspector against Skate ATL.
// Maps the game's window.__atl debug object to the hook names the inspector reads.
// Usage (from the project dir, with npm run dev on port 5174):
//   node scripts/scorecard-inspect.mjs http://localhost:5174 docs/art-loop/reports/<date>-scorecard
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const project = process.cwd();
const skill = path.join(project, '.claude/skills/threejs-qa-release/scripts/inspect-threejs-canvas.mjs');
const { inspectPage, summarize } = await import(skill);
const require = createRequire(path.join(project, 'package.json'));
const { chromium, devices } = require('@playwright/test');

const base = process.argv[2] ?? 'http://localhost:5174';
const out = process.argv[3] ?? 'artifacts/scorecard-baseline';
const url = `${base}/?level=beltline-eastside&mute=1`;

const initScript = () => {
  const until = async (test, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (test()) return true; } catch { /* not ready */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('game did not reach the state in time');
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  Object.defineProperty(window, '__THREE_GAME_DIAGNOSTICS__', {
    get() {
      const a = window.__atl;
      if (!a) return null;
      return { renderer: a.rendererInfo, render: a.render, quality: a.quality, look: a.look, gpu: a.gpu };
    },
  });
  window.__THREE_GAME_TEST_HOOKS__ = {
    async setState(name) {
      await until(() => window.__atl && window.__atl.ready && window.__atl.frames > 5, 90000);
      await until(() => { const p = window.__atl.level.props; return !p || p.loaded || p.error; }, 90000);
      await sleep(3000);
      if (name === 'rolling') {
        key('keydown', 'KeyW');
        await sleep(3500);
        key('keyup', 'KeyW');
        await sleep(300);
      }
      return { state: name };
    },
    // Skate ATL has no pause hook. The capture follows the state at once.
    setPausedForScreenshot() {},
  };
};

const browser = await chromium.launch({ channel: 'chromium' });
const reports = [];
try {
  for (const [mode, state] of [['desktop', 'spawn'], ['desktop', 'rolling'], ['mobile', 'spawn'], ['mobile', 'rolling']]) {
    const mobile = mode === 'mobile';
    const context = await browser.newContext(mobile ? { ...devices['iPhone 13'], userAgent: undefined } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await context.addInitScript(initScript);
    const page = await context.newPage();
    const reportPath = path.join(out, `${mode}-${state}.json`);
    let report;
    try {
      report = await inspectPage(page, { url, mobile, state, runId: 'baseline-2026-12-12', timeoutMs: 120000, wait: 0, screenshotPath: reportPath.replace(/\.json$/, '.png') });
    } finally {
      await context.close();
    }
    await mkdir(out, { recursive: true });
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    reports.push(report);
    console.log(summarize(report, reportPath));
    console.log('  diagnostics:', JSON.stringify(report.result?.diagnostics ?? null));
  }
} finally {
  await browser.close();
}
