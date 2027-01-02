import { defineScene } from "@gwenjs/core/scene";
import { backdropPage } from "@gwenjs/plugin-conformance/backdrop-page";
import * as backdrop from "#gwen/backdrop";
import * as visual from "#gwen/visual";

export const Main = defineScene("main", backdropPage(backdrop, visual));
