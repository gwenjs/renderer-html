import { definePlugin } from "@gwenjs/kit/plugin";

export interface HtmlPulseOptions {
  readonly layer: string;
  readonly periodFrames: number;
}

export const HtmlPulsePlugin = definePlugin(
  { provides: [], options: { defaults: { layer: "main", periodFrames: 60 } } },
  (_options: Readonly<HtmlPulseOptions>) => ({
    name: "gwen-html-fx",
    setup() {},
  }),
);
