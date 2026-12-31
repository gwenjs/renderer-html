import { defineScene } from "@gwenjs/core/scene";
import { hudPage } from "@gwenjs/plugin-conformance/hud-page";
import * as hud from "#gwen/hud";

export const Main = defineScene("main", hudPage(hud));
