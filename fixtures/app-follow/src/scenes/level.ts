import { useActor, useActorPool } from "#gwen/actor";
import { defineScene, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { Bullet, PooledPool } from "../actors/shot.js";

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
});
