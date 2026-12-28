// What a kit ships: built code that draws with `#gwen/visual` and names no renderer.
import { defineActor } from "#gwen/actor";
import { useBox } from "#gwen/visual";

export { score } from "./score.js";

export const Coin = defineActor(() => {
  useBox({ w: 40, h: 20, color: "#f00" });
});
