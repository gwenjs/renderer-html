import { defineScene } from "@gwenjs/core/scene";
import { drawingPage } from "@gwenjs/plugin-conformance/drawing-page";
import * as visual from "#gwen/visual";

export const Under = defineScene("drawing-under", drawingPage(visual), { keepAlive: true });
