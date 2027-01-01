import { useScenery, useTiles } from "@gwenjs/renderer-html/backdrop";
import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "#gwen/visual";
import type { Drawn } from "../plugins/lab.js";

export const Drawer = defineActor(({ maps = [], scenery = [], box }: Drawn) => {
  useTransform().setPosition(30, 20);
  const handles = maps.map((look) => useTiles(look));
  for (const look of scenery) useScenery(look);
  if (box) useBox(box);
  return { handles };
});
