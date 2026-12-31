// When a box and a HUD text are on the screen: the rule of `useOwnerVisibility` (gwenjs/gwen#2260), DOM level.
// Real engine, real scenes, real render host, real plugin. What Chromium paints is in tests/e2e/levels-box.pw.ts.
import { afterEach, describe, expect, it } from "vitest";
import { defineActor, defineActorPool, definePrefab, onEnable, onReset, useActor, useActorPool, useStates } from "#gwen/actor";
import { defineComponent, Types } from "#gwen/core";
import { onEnter } from "#gwen/scene";
import { getCurrentScope } from "@gwenjs/kit";
import type { EntityId } from "@gwenjs/schema";
import { useHudText } from "../src/hud.js";
import { useBox } from "../src/visual.js";
import { closeSessions } from "./support/host.js";
import type { Session } from "./support/host.js";
import { game, gate, shows, slotsOf } from "./support/navigation.js";

afterEach(async () => {
  gate.closed = false;
  gate.free();
  await closeSessions();
});

type Scope = ReturnType<typeof getCurrentScope>;
const Life = defineComponent({ name: "Life", schema: { left: Types.i32 }, defaults: { left: 1 } });
const LOOKS = {
  "a box": {
    draw: () => void useBox({ w: 10, h: 10, color: "#123" }),
    seen: (session: Session) => slotsOf(session, "gwen:visual").map(shows),
  },
  "a HUD text": {
    draw: () => useHudText("life", "top-left").set("1"),
    seen: ({ container }: Session) => [...container.ownerDocument.querySelectorAll<HTMLElement>("[data-gwen-hud]")].map(shows),
  },
};
const scenes = { meadow: { keepAlive: true } } as const;

for (const [look, { draw, seen }] of Object.entries(LOOKS))
  describe(look, () => {
    it("that a state makes while its scene wakes is shown, at the second wake too", async () => {
      const Guard = defineActor("Guard", definePrefab([Life]), () => {
        const mood = useStates("rest", { rest: {}, greet: { enter: draw }, wave: { enter: draw } });
        let wakes = 0;
        getCurrentScope()?.onStateChange((_, before) => {
          if (before === "asleep") mood.go((wakes += 1) % 2 === 1 ? "greet" : "wave");
        });
      });
      const { session, nav, pictures } = await game({
        scenes,
        also: (name) => {
          if (name !== "meadow") return;
          const guards = useActor(Guard);
          onEnter((_, { fresh }) => void (fresh && guards.spawn({ at: [0, 0] })));
        },
      });
      const read = async () => (await pictures(2, () => String(seen(session)))).at(-1);
      await nav.push("cave");
      expect(await read()).toBe("");
      for (let wake = 0; wake < 2; wake += 1) {
        await nav.back();
        expect(await read()).toBe("true");
        await nav.push("cave");
        expect(await read()).toBe("false");
      }
    });

    /** The actor of a pool, taken then given back. `more` runs in its factory, before its look is made. */
    async function pooled(more?: (scope: Scope) => void) {
      let scope: Scope = null;
      const Shot = defineActor("Shot", definePrefab([Life]), () => {
        scope = getCurrentScope();
        more?.(scope);
        draw();
      });
      const Shots = defineActorPool(Shot, { size: 1 });
      let take = (): EntityId | undefined => undefined;
      let free = (_id: EntityId): void => {};
      const { session, pictures } = await game({
        also: (name, { handle }) => {
          if (name !== "meadow") return;
          const pool = useActorPool(Shots);
          take = () => handle.engine.run(() => pool.acquire());
          free = (id) => pool.release(id);
        },
      });
      const read = async () => (await pictures(2, () => String(seen(session)))).at(-1);
      const id = take();
      expect([typeof id, await read()]).toEqual(["bigint", "true"]);
      if (id !== undefined) free(id);
      expect(await read()).toBe("false");
      return { read, take, scope: () => scope };
    }

    it("stays hidden when the game resumes its actor in its pool, and is shown when the actor is taken", async () => {
      const { read, take, scope } = await pooled();
      scope()?.resume();
      expect(await read()).toBe("false");
      take();
      expect(await read()).toBe("true");
    });

    for (const [name, on] of Object.entries({ onEnable, onReset }))
      it(`is hidden when its actor pauses in ${name}, as it leaves its pool, and shown when the actor resumes`, async () => {
        let paused = false;
        const { read, take, scope } = await pooled((mine) => on(() => void (paused && mine?.pause())));
        paused = true;
        take();
        expect(await read()).toBe("false");
        scope()?.resume();
        expect(await read()).toBe("true");
      });
  });
