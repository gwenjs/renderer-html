import { defineActor, onStart, useActor, useEntityId, useTransform } from "#gwen/actor";
import { defineScene } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

const Coin = defineActor(() => {
  const id = useEntityId();
  useTransform();
  const html = useHTML("world", String(id));
  onStart(() => {
    html.mount('<div data-shot="coin" style="width:10px;height:10px;background:gold"></div>');
    html.follow(id);
  });
});

export const Level = defineScene("level", () => {
  const coins = useActor(Coin);
  if (window.holdLab !== undefined) {
    window.holdLab.spawn = () => void coins.spawn({ at: [300, 200] });
  }
});
