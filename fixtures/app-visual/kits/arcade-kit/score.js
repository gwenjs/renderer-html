// What a kit ships: built code that writes with `#gwen/hud` and names no renderer.
import { useHudText } from "#gwen/hud";

export function score() {
  useHudText("score", "top-left").set("SCORE   12");
  useHudText("never-set", "top-left");
  const emptied = useHudText("emptied", "top-left");
  emptied.set("gone");
  emptied.set("");
  useHudText("lives", "top-left").set("LIVES 3\nTWO");
  useHudText("time", "top-right").set("99");
}
