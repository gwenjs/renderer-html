import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { Drawn } from "../actors/box.js";
import { Coin, score } from "arcade-kit";

const RED = "#f00";
const LIME = "#0f0";
const BLUE = "#00f";

export const Level = defineScene("level", () => {
  const drawn = useActor(Drawn);
  const coins = useActor(Coin);
  score();
  onEnter(() => {
    // The default anchor is the centre. This one has no transform: it is at (0, 0).
    drawn.spawn({ looks: [{ w: 40, h: 20, color: RED }] });
    drawn.spawn({ looks: [{ w: 40, h: 20, color: RED, anchor: [0, 0] }] }, { at: [100, 0] });
    drawn.spawn({ looks: [{ w: 40, h: 20, color: RED, anchor: [0.5, 1] }] }, { at: [200, 0] });
    // Turned by 90 degrees and twice as long, about the anchor.
    drawn.spawn(
      { looks: [{ w: 40, h: 20, color: RED, anchor: [0, 0] }] },
      { at: [300, 0], rotation: Math.PI / 2, scale: [2, 1] },
    );
    // A world in small units: half a unit is 20 pixels here.
    drawn.spawn({ looks: [{ w: 0.5, h: 1.25, color: RED }] }, { at: [-100, 0], scale: 40 });
    drawn.spawn({ looks: [{ w: 60, h: 60, color: RED, round: true }] }, { at: [-200, 0] });
    drawn.spawn({ looks: [{ w: 60, h: 60, color: RED, opacity: 0.5 }] }, { at: [-300, 0] });
    drawn.spawn({ looks: [{ w: 60, h: 60, color: RED, visible: false }] }, { at: [-400, 0] });
    coins.spawn({ at: [400, 0] });
    // Red is made first and is in front of lime, which is in front of blue, made last.
    drawn.spawn(
      {
        looks: [
          { w: 20, h: 20, color: RED, order: 1 },
          { w: 40, h: 40, color: LIME, order: 0.5 },
          { w: 60, h: 60, color: BLUE },
        ],
      },
      { at: [0, 200] },
    );
  });
});
