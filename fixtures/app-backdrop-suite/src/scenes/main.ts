import { defineScene } from "@gwenjs/core/scene";
import { backdropPage } from "@gwenjs/plugin-conformance/backdrop-page";
import * as backdrop from "#gwen/backdrop";

export const Main = defineScene("main", backdropPage(backdrop));
