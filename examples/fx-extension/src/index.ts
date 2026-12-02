import { definePlugin } from "@gwenjs/kit/plugin";
import { GwenError } from "@gwenjs/schema";
import type { HtmlFrame } from "@gwenjs/renderer-html/extension";

export interface HtmlPulseOptions {
  readonly layer: string;
  readonly periodFrames: number;
}

export const HtmlPulsePlugin = definePlugin(
  {
    provides: [],
    options: {
      defaults: { layer: "main", periodFrames: 60 },
      validate: (o) =>
        Number.isInteger(o.periodFrames) && o.periodFrames > 0
          ? []
          : [
              {
                path: "periodFrames",
                expected: "an integer > 0",
                received: String(o.periodFrames),
                owner: "gwen-html-fx",
              },
            ],
    },
  },
  (options: Readonly<HtmlPulseOptions>) => {
    let element: HTMLElement | undefined;
    return {
      name: "gwen-html-fx",
      requires: {
        plugins: [{ name: "@gwenjs/renderer-html", extensionApi: { major: 1, minor: 0 } }],
      },
      setup(engine) {
        const html = engine.inject("renderer-html:extension");
        const layer = html.layer(options.layer);
        if (layer === undefined) {
          throw new GwenError(
            "HTML_FX:LAYER_UNKNOWN",
            `Layer "${options.layer}" is not declared by renderer-html.`,
            { composable: "HtmlPulsePlugin" },
          );
        }
        const target = layer.element;
        element = target;
        target.classList.add("gwen-fx-pulse");
        engine.hooks.hook("renderer-html:frame", (frame: HtmlFrame) => {
          target.style.setProperty(
            "--gwen-fx-pulse",
            String((frame.frameCount % options.periodFrames) / options.periodFrames),
          );
        });
      },
      teardown() {
        element?.classList.remove("gwen-fx-pulse");
        element?.style.removeProperty("--gwen-fx-pulse");
        element = undefined;
      },
    };
  },
);
