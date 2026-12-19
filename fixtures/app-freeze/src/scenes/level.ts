import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** A pulsing badge (a CSS animation) with a spark in it (a Web Animation from `element.animate()`). */
export const Level = defineScene("level", () => {
  const hud = useHTML("hud", "badge");
  onEnter(() => {
    const badge = document.createElement("span");
    badge.id = "badge";
    badge.textContent = "Low health";
    badge.style.animation = "pulse 1s linear infinite";
    const spark = document.createElement("i");
    spark.id = "spark";
    badge.appendChild(spark);
    hud.mount(badge);
    spark.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1000, iterations: Infinity });
  });
});
