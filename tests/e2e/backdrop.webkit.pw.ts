/** The maps and the scenery, in WebKit: it draws between two pixels what Chromium with no graphics card rounds. */
import { test } from "@playwright/test";
import { GAME, seamTests, viewportTests } from "./support/backdrop.js";

test.use(GAME);
seamTests();
viewportTests();
