// The pictures of a `push` that leaves a `keepAlive` scene (#74), DOM level. Cut from long-navigation.test.ts.
// Real engine, real scenes, real render host, real plugin. What Chromium paints is in tests/e2e/levels.pw.ts.
import { afterEach, describe, expect, it } from "vitest";
import { defineActor, useActor, useEntityId } from "#gwen/actor";
import { onEnter } from "#gwen/scene";
import { useHTML } from "../src/composables/use-html.js";
import { useBox } from "../src/visual.js";
import { closeSessions, inner } from "./support/host.js";
import type { Session } from "./support/host.js";
import { CAVE, changes, gate, game, HALF, MEADOW, settle, shows, slotsOf, texts } from "./support/navigation.js";

afterEach(async () => {
  gate.closed = false;
  gate.free();
  await closeSessions();
});

describe("a push that leaves a keepAlive scene", () => {
  const kept = { scenes: { meadow: { keepAlive: true } } } as const;
  const hiddenOf = (session: Session) => slotsOf(session, "world").filter((slot) => slot.hidden).map((slot) => slot.textContent);

  for (const fps of [60, 144])
    it(`at ${fps} pictures a second: no empty picture, there and back, and its slots stay in the page`, async () => {
      const { session, nav, pictures } = await game(kept);
      const own = slotsOf(session, "world");
      const seen: string[] = [texts(session)];
      for (const move of [() => nav.push("cave"), () => nav.back()]) {
        await move();
        await settle();
        seen.push(texts(session), ...(await pictures(4, undefined, fps)));
        // Hidden behind the cave, then shown again: the same elements, with what they hold.
        expect(own.map((slot) => [slot.isConnected, slot.textContent, slot.hidden])).toEqual(
          ["meadow:wall", "meadow:hero"].map((text) => [true, text, seen.at(-1) === CAVE]),
        );
      }
      expect(changes(seen)).toEqual([MEADOW, CAVE, MEADOW]);
    });

  it("that lasts (an async onExit): the kept level stays alone, then the two change on one picture", async () => {
    const { session, nav, pictures } = await game({ ...kept, wait: ["onExit", "meadow"] });
    const moving = nav.push("cave");
    expect(await pictures(3)).toEqual([MEADOW, MEADOW, MEADOW]);
    gate.free();
    await moving;
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual([MEADOW, CAVE]);
    expect(hiddenOf(session)).toEqual(["meadow:wall", "meadow:hero"]);
  });

  for (const from of ["meadow", "empty"])
    it(`whose next scene enters slowly: that scene shows once the kept one (${from}) sleeps`, async () => {
      const { nav, pictures } = await game({ scenes: { [from]: { keepAlive: true } }, wait: ["onEnter", "cave"] });
      if (from === "empty") await nav.replace("empty");
      const moving = nav.push("cave");
      expect(changes(await pictures(3))).toEqual([CAVE]);
      gate.free();
      await moving;
    });

  it("to a scene that draws nothing: a region set before the next picture does not move the kept level", async () => {
    const { session, engine, nav, pictures } = await game(kept);
    const look = () => `${texts(session)} ${inner(session.container, "world").parentElement?.style.width}`;
    await nav.push("empty");
    engine.inject("viewportManager").set("main", HALF);
    expect([look(), ...(await pictures(1, look))]).toEqual([`${MEADOW} 800px`, " 400px"]);
  });

  it("takes no click between the push and the next picture, and takes them again after the back", async () => {
    const { session, nav, pictures } = await game(kept);
    let clicks = 0;
    const [wall] = slotsOf(session, "world");
    wall?.firstChild?.addEventListener("click", () => (clicks += 1));
    const click = () => wall?.firstChild?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await nav.push("cave");
    expect([wall && shows(wall), wall?.hasAttribute("inert")]).toEqual([true, true]);
    click();
    expect(clicks).toBe(0);
    await pictures(1);
    await nav.back();
    await pictures(1);
    click();
    expect([clicks, wall?.hasAttribute("inert")]).toEqual([1, false]);
  });

  it("keeps the content of a framework: not cleaned by the push, nor by the back", async () => {
    let cleaned = 0;
    const renderFn = (content: unknown, container: HTMLElement) => {
      container.textContent = String(Reflect.get(Object(content), "text"));
      return () => void (cleaned += 1);
    };
    const { session, nav, pictures } = await game({
      ...kept,
      renderer: { renderFn },
      also: (name) => {
        if (name !== "meadow") return;
        const sign = useHTML("world", "sign");
        sign.mount({ text: "meadow:sign" });
        sign.syncWorldPosition(1, 1);
      },
    });
    await nav.push("cave");
    await pictures(2);
    expect([texts(session), cleaned]).toEqual([CAVE, 0]);
    await nav.back();
    expect(changes(await pictures(2))).toEqual([`${MEADOW} meadow:sign`]);
    expect(cleaned).toBe(0);
  });

  it("what its onEnter drew stays until the next picture too, then goes, and comes back whole", async () => {
    const { session, nav, pictures } = await game({
      ...kept,
      also: (name) =>
        name === "meadow" &&
        onEnter(() => {
          const flag = useHTML("world", "flag");
          flag.mount("meadow:flag");
          flag.syncWorldPosition(1, 1);
        }),
    });
    const whole = `${MEADOW} meadow:flag`;
    expect(texts(session)).toBe(whole);
    await nav.push("cave");
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual([whole, CAVE]);
    expect(hiddenOf(session)).toEqual(["meadow:wall", "meadow:hero"]);
    await nav.back();
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual([CAVE, whole]);
  });

  it("that fails: the kept level stays, whole and awake", async () => {
    const { session, nav, pictures } = await game({
      ...kept,
      also: (name) => name === "cave" && onEnter(() => Promise.reject(new Error("no"))),
    });
    await expect(nav.push("cave")).rejects.toThrow("no");
    await settle();
    expect(changes([texts(session), ...(await pictures(3))])).toEqual([MEADOW]);
    expect(slotsOf(session, "world").map((slot) => slot.hasAttribute("inert"))).toEqual([false, false]);
  });

  it("a box is as the slots: on the picture of the push still, hidden with the next one", async () => {
    const Crate = defineActor(() => void (useEntityId(), useBox({ w: 10, h: 10, color: "#123" })));
    const { session, nav, pictures } = await game({
      ...kept,
      also: (name) => {
        if (name !== "meadow") return;
        const crates = useActor(Crate);
        let made = false;
        onEnter(() => {
          if (!made) crates.spawn({ at: [0, 0] });
          made = true;
        });
      },
    });
    const boxes = () => String(slotsOf(session, "gwen:visual").filter(shows).length);
    const both = () => `${texts(session)} ${boxes()}`;
    const seen = [...(await pictures(2, both))];
    for (const move of [() => nav.push("cave"), () => nav.back()]) {
      await move();
      await settle();
      seen.push(both(), ...(await pictures(2, both)));
    }
    expect(changes(seen)).toEqual([`${MEADOW} 1`, `${CAVE} 0`, `${MEADOW} 1`]);
  });
});
