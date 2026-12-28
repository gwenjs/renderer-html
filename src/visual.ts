/** @file `@gwenjs/renderer-html/visual`: the entry, which draws nothing yet (#62). */
import type { VisualEntry } from "@gwenjs/schema";

export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

export const useBox: VisualEntry["useBox"] = () => ({ set: () => {} });
