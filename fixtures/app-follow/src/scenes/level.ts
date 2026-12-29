import { useActor, useActorPool } from "#gwen/actor";
import { defineScene, onEnter, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { Bar, Bullet, Flag, PooledPool, Turner } from "../actors/shot.js";

/** Spawns a bullet (y 200) after 30 and 60 updates and a pooled actor (y -200) after 30, in a running game. */
const Shooter = defineSystem("shooter", () => {
  const bullet = useActor(Bullet);
  const pool = useActorPool(PooledPool);
  let step = 0;
  onUpdate(() => {
    step += 1;
    if (step === 30 || step === 60) bullet.spawn();
    if (step === 30) pool.acquire();
  });
});

export const Level = defineScene("level", () => {
  useActorPool(PooledPool);
  useSystem(Shooter());
  // A bar turned by 90 degrees and twice as long, one that it carries, and one in the flow of its slot.
  const bars = useActor(Bar);
  const flags = useActor(Flag);
  const turners = useActor(Turner);
  const turn = Math.PI / 2;
  onEnter(() => {
    const entityId = bars.spawn({ name: "turned" }, { at: [-200, 0], rotation: turn, scale: [2, 1] });
    bars.spawn({ name: "child" }, { at: [60, 0], parent: { entityId } });
    bars.spawn({ name: "flow", flow: true }, { at: [-100, -100], rotation: turn, scale: [2, 1] });
    // A flag that carries another one, and is mirrored: the way a character turns round.
    const carrier = flags.spawn({ at: [-400, 150], scale: [-1, 1] });
    flags.spawn({ at: [100, 10], parent: { entityId: carrier } });
    flags.spawn({ at: [60, 10], parent: { entityId: turners.spawn({ at: [0, 280] }) } });
  });
});
