// The Vite config of the Playwright dev server (playwright.config.js).
//
// It is the config of the game (vite.config.js) with no file watch and no
// HMR (#562). With the normal dev server, a change to a module of the page
// during a run (an edit, a `git merge`, a `git checkout`) makes Vite reload
// the page. The spec then fails with "Execution context was destroyed,
// most likely because of a navigation". A run takes up to 45 minutes, so a
// change in the checkout during a run is likely.
//
// Without the watch, the server does not see a change to a module that it
// already sent. A module that it sends for the first time comes from the
// disk at that time. Do not change the checkout during a run.

import config from "../vite.config.js";

export default {
  ...config,
  server: { ...config.server, hmr: false, watch: null },
};
