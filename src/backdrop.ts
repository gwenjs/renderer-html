/** @file The maps of tiles and the scenery. Not drawn yet. */

import type { BackdropEntry } from "@gwenjs/schema";

const nothing = { set(): void {} };

export const useTiles: BackdropEntry["useTiles"] = () => nothing;

export const useScenery: BackdropEntry["useScenery"] = () => nothing;
