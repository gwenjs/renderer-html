/** UI of a sleeping `keepAlive` scene (#38). Real engine, real WASM, real plugin, real scene runtime. */

import { afterEach, describe, expect, it } from "vitest";
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import type { GwenSceneNavigator } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

/** A button that counts the clicks it receives. */
function counter(): { el: HTMLButtonElement; clicks: () => number } {
  let clicks = 0;
  const el = document.createElement("button");
  el.addEventListener("click", () => (clicks += 1));
  return { el, clicks: () => clicks };
}
type Counter = ReturnType<typeof counter>;

/** What a player gets from the button: its slot state and the clicks that reached it on one click. */
function look(button: Counter): {
  hidden: boolean;
  inert: boolean;
  ariaHidden: string | null;
  clicks: number;
} {
  const slot = button.el.closest<HTMLElement>("[data-gwen-slot]");
  const before = button.clicks();
  button.el.click();
  return {
    hidden: slot?.hasAttribute("hidden") ?? false,
    inert: slot?.hasAttribute("inert") ?? false,
    ariaHidden: slot?.getAttribute("aria-hidden") ?? null,
    clicks: button.clicks() - before,
  };
}
const AWAKE = { hidden: false, inert: false, ariaHidden: null, clicks: 1 };
const ASLEEP = { hidden: true, inert: true, ariaHidden: "true", clicks: 0 };

/**
 * A kept Town with a shop button (scene slot), a badge (actor slot) and a mail slot its actor fills
 * from a message handler; a House to push; a Title to replace with.
 */
async function town() {
  const session = await openSession({ layers: { hud: { order: 100 } } }, true, undefined, {
    scenes: true,
  });
  await session.handle.advance(1, 1 / 60);
  const shop = counter();
  const badge = counter();
  const mail = counter();
  const door = counter();
  const inbox: { deliver?: () => void } = {};
  const Badge = defineActor(definePrefab([]), () => {
    useHTML("hud", "badge").mount(badge.el);
    const letters = useHTML("hud", "mail");
    // A message handler: it runs outside the frame loop, while the Town sleeps too.
    inbox.deliver = () => letters.mount(mail.el);
    return {};
  });
  let spawned = false;
  const Town = defineScene(
    "Town",
    () => {
      useHTML("hud", "shop").mount(shop.el);
      const actors = useActor(Badge);
      onEnter(() => {
        if (spawned) return;
        spawned = true;
        actors.spawn();
      });
    },
    { keepAlive: true },
  );
  const House = defineScene("House", () => {
    const ui = useHTML("hud", "door");
    onEnter(() => ui.mount(door.el));
  });
  const Title = defineScene("Title", () => {
    const ui = useHTML("hud", "title");
    onEnter(() => ui.mount("<h1>Title</h1>"));
  });
  await startScenes(
    session.handle.engine,
    (registry) => {
      registry.register(Town);
      registry.register(House);
      registry.register(Title);
    },
    "Town",
  );
  const nav: GwenSceneNavigator = session.handle.engine.run(() => useScenes());
  const deliver = (): void => {
    if (inbox.deliver === undefined) throw new Error("the Badge actor did not run");
    inbox.deliver();
  };
  const slots = (): string[] =>
    [...session.container.querySelectorAll("[data-gwen-slot]")].map(
      (slot) => slot.getAttribute("data-gwen-slot") ?? "",
    );
  return { session, nav, shop, badge, mail, door, deliver, slots };
}

describe("a keepAlive Town asleep under a pushed House", () => {
  it("core dormancy alone (decision 15): the slots of the sleeping Town are hidden and receive 0 click", async () => {
    const { nav, shop, badge, door } = await town();
    const awake = { shop: look(shop), badge: look(badge) };
    await nav.push("House");
    expect({
      awake,
      asleep: { shop: look(shop), badge: look(badge), door: look(door) },
    }).toEqual({
      awake: { shop: AWAKE, badge: AWAKE },
      asleep: { shop: ASLEEP, badge: ASLEEP, door: AWAKE },
    });
  });

  it("back() shows the same nodes again and they take clicks, on a second round trip too", async () => {
    const { nav, shop, badge } = await town();
    const slot = shop.el.closest("[data-gwen-slot]");
    const cycles: unknown[] = [];
    for (let cycle = 0; cycle < 2; cycle += 1) {
      await nav.push("House");
      const asleep = { shop: look(shop), badge: look(badge) };
      await nav.back();
      cycles.push({
        asleep,
        awake: { shop: look(shop), badge: look(badge) },
        sameNode: slot !== null && shop.el.closest("[data-gwen-slot]") === slot,
      });
    }
    const cycle = {
      asleep: { shop: ASLEEP, badge: ASLEEP },
      awake: { shop: AWAKE, badge: AWAKE },
      sameNode: true,
    };
    expect(cycles).toEqual([cycle, cycle]);
  });

  it("a slot an actor of the sleeping Town mounts while it sleeps is hidden at once, and shown after back()", async () => {
    const { nav, mail, deliver } = await town();
    await nav.push("House");
    deliver();
    const asleep = look(mail);
    await nav.back();
    expect({ asleep, awake: look(mail) }).toEqual({ asleep: ASLEEP, awake: AWAKE });
  });

  it("replace('Title') from the House keeps the Town asleep in the history: its slots stay hidden", async () => {
    const { nav, shop, badge } = await town();
    await nav.push("House");
    await nav.replace("Title");
    expect({ kept: nav.kept, shop: look(shop), badge: look(badge) }).toEqual({
      kept: 1,
      shop: ASLEEP,
      badge: ASLEEP,
    });
  });

  it("replace('Title', clearHistory) from the House destroys the sleeping Town: 0 node of the Town is left", async () => {
    const { nav, shop, badge, slots } = await town();
    await nav.push("House");
    const before = slots().sort();
    await nav.replace("Title", undefined, { clearHistory: true });
    expect({
      before,
      kept: nav.kept,
      after: slots(),
      connected: [shop.el.isConnected, badge.el.isConnected],
    }).toEqual({
      before: ["badge", "door", "shop"],
      kept: 0,
      after: ["title"],
      connected: [false, false],
    });
  });

  it("engine.stop() while the Town sleeps leaves 0 node of the Town", async () => {
    const { session, nav, shop, badge, slots } = await town();
    await nav.push("House");
    const before = slots().sort();
    await session.handle.engine.stop();
    expect({
      before,
      after: slots(),
      connected: [shop.el.isConnected, badge.el.isConnected],
    }).toEqual({
      before: ["badge", "door", "shop"],
      after: [],
      connected: [false, false],
    });
  });
});
