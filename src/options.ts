/**
 * @file Option checks of `@gwenjs/renderer-html`, shared by the plugin and its module.
 */

import type { GwenConfigIssue } from "@gwenjs/schema";
import type { HTMLRendererOptions } from "./html-renderer-service.js";

const OWNER = "@gwenjs/renderer-html";

/** Module flag of `htmlFreezeCovered`, declared in `module.ts`: no define means on. */
declare const __GWEN_HTML_FREEZE_COVERED__: boolean | undefined;
const FREEZE =
  typeof __GWEN_HTML_FREEZE_COVERED__ !== "undefined" ? __GWEN_HTML_FREEZE_COVERED__ : true;

function issue(path: string, expected: string, received: string): GwenConfigIssue {
  return { path, expected, received, owner: OWNER };
}

/** The issues of one layer definition: `order` is a finite number, `coordinate` is a known space. */
function layerIssues(
  path: string,
  def: { order: unknown; coordinate?: unknown },
): GwenConfigIssue[] {
  const issues: GwenConfigIssue[] = [];
  if (typeof def.order !== "number" || !Number.isFinite(def.order)) {
    issues.push(issue(`${path}.order`, "a finite number", String(def.order)));
  }
  if (def.coordinate !== undefined && def.coordinate !== "world" && def.coordinate !== "screen") {
    issues.push(issue(`${path}.coordinate`, '"world" or "screen"', String(def.coordinate)));
  }
  return issues;
}

/**
 * The issues `engine.use()` rejects with `CORE:PLUGIN_OPTIONS_INVALID` before `setup` runs, and
 * the module reports at config time.
 */
export function validateRendererHtmlOptions(
  options: Readonly<
    Partial<Pick<HTMLRendererOptions, "layers" | "layerTemplates" | "freezeCoveredUi">>
  >,
): readonly GwenConfigIssue[] {
  const issues: GwenConfigIssue[] = [];
  if (FREEZE && options.freezeCoveredUi !== undefined) {
    const freeze: unknown = options.freezeCoveredUi;
    if (typeof freeze !== "boolean") {
      issues.push(issue("freezeCoveredUi", "a boolean", JSON.stringify(freeze)));
    }
  }
  // An absent `layers` takes the default: only a declared record is checked.
  if (options.layers !== undefined) {
    const layers = Object.entries(options.layers);
    if (layers.length === 0) issues.push(issue("layers", "at least one layer", "no layer"));
    for (const [name, def] of layers) issues.push(...layerIssues(`layers.${name}`, def));
  }
  for (const [key, def] of Object.entries(options.layerTemplates ?? {})) {
    if (!key.includes("{id}")) {
      issues.push(issue(`layerTemplates.${key}`, "a key containing {id}", JSON.stringify(key)));
    }
    issues.push(...layerIssues(`layerTemplates.${key}`, def));
  }
  return issues;
}
