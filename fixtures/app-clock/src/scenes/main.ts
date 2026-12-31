import { defineScene } from "@gwenjs/core/scene";
import { clockPage } from "@gwenjs/plugin-conformance/clock-page";
import { useSprite } from "@gwenjs/sprite";

export const Main = defineScene("main", clockPage(useSprite));
