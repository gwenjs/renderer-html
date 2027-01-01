// The looks of `#gwen/visual` are in every viewport (#142). What the browsers paint is in tests/e2e/support/looks-viewports.ts.
// Real engine and real WASM, real render host, real plugin, real scenes (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { defineActor, useActor, useEntityId } from "#gwen/actor";
import { withCleanup } from "#gwen/core";
import { onEnter } from "#gwen/scene";
import { getCurrentScope } from "@gwenjs/kit";
import type { EntityId, ViewportRegion } from "@gwenjs/schema";
import { RENDERER_HTML_PLUGIN_NAME } from "../src/extension.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import { useBox } from "../src/visual.js";
import type { BoxLook, HexColor } from "../src/visual.js";
import { camera, closeSessions, inner, LAYERS, openSession, painted } from "./support/host.js";
import type { Session } from "./support/host.js";
import { game, gate, HALF, settle, shows, texts } from "./support/navigation.js";

afterEach(async () => {
  gate.closed = false;
  gate.free();
  await closeSessions();
});

const RIGHT: ViewportRegion = { x: 0.5, y: 0, width: 0.5, height: 1 };
const LOOKS = '[data-gwen-layer^="renderer:html:gwen:visual"]';

/** For each layer of looks, from the back to the front, the colours of the boxes that show. */
function seen({ container }: Session): string {
  return [...container.querySelectorAll<HTMLElement>(LOOKS)]
    .map((layer) => {
      const slots = [...layer.querySelectorAll<HTMLElement>("[data-gwen-slot]")];
      const colors = slots.filter(shows).map(({ firstElementChild: el }) => (el instanceof HTMLElement ? el.style.background : "empty"));
      return `${layer.dataset.gwenLayer?.replace("renderer:html:gwen:visual", "") || "first"} ${colors.join(" ")}`.trim();
    })
    .join(" | ");
}
const elements = ({ container }: Session): number => container.querySelectorAll(`${LOOKS} [data-gwen-slot]`).length;

interface Made {
  readonly id: EntityId;
  readonly box: ReturnType<typeof useBox>;
  readonly scope: ReturnType<typeof getCurrentScope>;
}

/** A game whose scene `meadow` shows a red box, and `cave` a blue one. `right`: a second viewport from the start. */
async function play({ right = true, ...asked }: Parameters<typeof game>[0] & { right?: boolean } = {}) {
  const made: Record<string, Made> = {};
  const Crate = defineActor(({ look }: { look: BoxLook }) => {
    made[look.color] = { id: useEntityId(), box: useBox(look), scope: getCurrentScope() };
  });
  const colors: Record<string, HexColor> = { meadow: "#f00", cave: "#00f" };
  const crates: Record<string, { spawn(look: Partial<BoxLook>): void; despawn(color: HexColor): void }> = {};
  const all = await game({
    ...asked,
    first(engine) {
      if (!right) return;
      engine.hooks.hook("viewport:add", ({ id }) => {
        if (id === "main") engine.inject("viewportManager").set("right", RIGHT);
      });
    },
    also(name) {
      const color = colors[name];
      if (color === undefined) return;
      const handle = useActor(Crate);
      const scene = getCurrentScope();
      const own = {
        spawn: (look: Partial<BoxLook>) => void scene?.run(() => handle.spawn({ look: { w: 10, h: 10, color, ...look } }, { at: [0, 0] })),
        despawn: (gone: HexColor) => void (made[gone] && handle.despawn(made[gone].id)),
      };
      crates[name] = own;
      onEnter((_, { fresh }) => void (fresh && own.spawn({})));
    },
  });
  const viewports = all.engine.inject("viewportManager");
  /** What the next picture shows. */
  const read = async () => (await all.pictures(1, () => seen(all.session)))[0];
  return { ...all, made, viewports, read, crates };
}

describe("the looks in two viewports", () => {
  it("their layers are under the ones of order 1 of the game, the last viewport in front", async () => {
    const { session, viewports, read } = await play({ renderer: { layers: { ...LAYERS, main: { order: 1 } } } });
    await read();
    viewports.set("map", HALF);
    expect(painted(session)).toEqual(["gwen:visual", "gwen:visual:right", "gwen:visual:map", "main", "world", "hud"]);
  });

  it("each look is in both, in the same order", async () => {
    const { crates, made, read } = await play();
    crates.meadow?.spawn({ color: "#0f0", order: 1 });
    crates.meadow?.spawn({ color: "#fff", order: -1 });
    expect(await read()).toBe("first #fff #f00 #0f0 | :right #fff #f00 #0f0");
    made["#0f0"]?.box.set({ order: -2 });
    expect(await read()).toBe("first #0f0 #fff #f00 | :right #0f0 #fff #f00");
  });

  it("each layer has the camera and the region of its viewport", async () => {
    const { session, engine, viewports, pictures } = await play();
    viewports.set("main", HALF);
    engine.inject("cameraManager").set("right", camera(40, 10, 2, true, "right"));
    await pictures(2);
    expect(inner(session.container, "gwen:visual").style.transform).toBe("translate(100px, 300px) scale(1)");
    expect(inner(session.container, "gwen:visual:right").style.transform).toBe("translate(120px, 280px) scale(2)");
    const { left, width } = inner(session.container, "gwen:visual:right").parentElement?.style ?? {};
    expect([left, width]).toEqual(["400px", "400px"]);
  });

  it("a change shows in both on the same picture, and the end of the actor leaves no element", async () => {
    const { session, crates, made, read } = await play();
    await read();
    made["#f00"]?.box.set({ color: "#abc" });
    expect(seen(session)).toBe("first #abc | :right #abc");
    made["#f00"]?.box.set({ visible: false });
    expect(seen(session)).toBe("first | :right");
    made["#f00"]?.box.set({ visible: true });
    made["#f00"]?.scope?.pause();
    expect(seen(session)).toBe("first | :right");
    made["#f00"]?.scope?.resume();
    expect(seen(session)).toBe("first #abc | :right #abc");
    crates.meadow?.despawn("#f00");
    expect([seen(session), elements(session)]).toEqual(["first | :right", 0]);
  });

  it("two engines on one page hold each their looks", async () => {
    const [one, other] = [await play(), await play()];
    other.made["#f00"]?.box.set({ color: "#0f0" });
    other.viewports.remove("right");
    expect([await one.read(), await other.read()]).toEqual(["first #f00 | :right #f00", "first #0f0"]);
  });

  it("the renderer takes its layers away when it stops", async () => {
    const { session, engine, read } = await play();
    expect(await read()).toBe("first #f00 | :right #f00");
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    expect(seen(session)).toBe("");
    await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    engine.inject("viewportManager").remove("right");
    engine.inject("viewportManager").set("right", RIGHT);
    expect(await read()).toBe("");
  });
});

describe("with one viewport", () => {
  it("there is one layer, and the page is the same once a second one came and left", async () => {
    const { session, viewports, pictures } = await play({ right: false });
    const page = (): string => session.container.innerHTML;
    await pictures(2);
    const before = page();
    expect(seen(session)).toBe("first #f00");
    viewports.set("right", RIGHT);
    await pictures(2);
    expect(page()).not.toBe(before);
    viewports.remove("right");
    await pictures(1);
    expect(page()).toBe(before);
  });

  it("the option viewportId keeps the looks in this viewport", async () => {
    const { session, engine, viewports, pictures, read } = await play({ renderer: { viewportId: "right" } });
    engine.inject("cameraManager").set("right", camera(40, 10, 2, true, "right"));
    viewports.set("map", HALF);
    await pictures(2);
    expect(await read()).toBe("first #f00");
    expect(inner(session.container, "gwen:visual").style.transform).toBe("translate(120px, 280px) scale(2)");
  });
});

describe("a viewport that comes or leaves", () => {
  it("gains the looks on its first picture and leaves no element, and the extensions are told", async () => {
    const { session, engine, viewports, crates, made, read } = await play({ right: false });
    const told: string[] = [];
    engine.hooks.hook("renderer-html:layer-added", ({ name, viewportId }) => void told.push(`+${name} ${viewportId}`));
    engine.hooks.hook("renderer-html:layer-removed", (name) => void told.push(`-${name}`));
    viewports.set("right", RIGHT);
    expect(await read()).toBe("first #f00 | :right #f00");
    const names = engine.inject("renderer-html:extension").layerNames();
    expect(names).toContain("gwen:visual:right");
    viewports.remove("right");
    expect([seen(session), elements(session)]).toEqual(["first #f00", 1]);
    expect(engine.inject("renderer-html:extension").layerNames()).toEqual(names.filter((name) => name !== "gwen:visual:right"));
    // Changed while it is away: it comes back as it is now.
    made["#f00"]?.box.set({ color: "#abc" });
    crates.meadow?.spawn({ color: "#0f0", order: -1 });
    viewports.set("right", RIGHT);
    expect(await read()).toBe("first #0f0 #abc | :right #0f0 #abc");
    expect(told).toEqual(["+gwen:visual:right right", "-gwen:visual:right", "+gwen:visual:right right"]);
  });

  it("the first viewport that leaves for good takes its looks only", async () => {
    const lost: string[] = [];
    const logger = { providers: [{ handle: (entry: object) => void lost.push(JSON.stringify(entry)) }], minLevel: "warn" } as const;
    const { session, viewports, read } = await play({ logger });
    viewports.remove("main");
    expect(await read()).toBe("first | :right #f00");
    expect(elements(session)).toBe(1);
    viewports.set("left", HALF);
    expect(await read()).toBe("first | :right #f00 | :left #f00");
    // Nothing is written to the looks of the one that is away, so the renderer has nothing to say about them.
    expect(lost.filter((entry) => entry.includes("gwen:visual"))).toEqual([]);
    viewports.set("main", HALF);
    expect(await read()).toBe("first #f00 | :right #f00 | :left #f00");
  });

  it("nothing is written any more to the elements of a viewport that left", async () => {
    const { session, viewports, made, read } = await play();
    await read();
    const old = session.container.querySelector<HTMLElement>('[data-gwen-layer$=":right"] [data-gwen-slot] > div');
    expect(old?.style.background).toBe("#f00");
    viewports.remove("right");
    made["#f00"]?.box.set({ color: "#abc" });
    expect([old?.style.background, old?.isConnected]).toEqual(["#f00", false]);
  });

  for (const [name, ids, wanted] of [
    ["in another order", ["right", "main"], "first #f00 | :main #f00"],
    ["without the one that left", ["main"], "first #f00"],
  ] as const)
    it(`before the first picture, ${name}: each viewport has the looks once`, async () => {
      const session = await openSession();
      const { engine } = session.handle;
      const viewports = engine.inject("viewportManager");
      viewports.set("right", RIGHT);
      const Crate = defineActor(() => void useBox({ w: 10, h: 10, color: "#f00" }));
      await engine.use(Crate.plugin);
      engine.run(() => withCleanup(() => useActor(Crate).spawn({ at: [0, 0] })));
      for (const id of ["main", "right"]) viewports.remove(id);
      for (const id of ids) viewports.set(id, id === "main" ? HALF : RIGHT);
      await session.handle.advance(2, 1 / 60);
      expect(seen(session)).toBe(wanted);
    });
});

describe("a scene that sleeps", () => {
  const kept = { scenes: { meadow: { keepAlive: true } } } as const;

  it("shows its looks in no viewport, and in all of them on the picture of its wake", async () => {
    const { session, nav, pictures } = await play(kept);
    const film: string[] = [];
    for (const move of [() => nav.push("cave"), () => nav.back()]) {
      await move();
      await settle();
      film.push(seen(session), ...(await pictures(3, () => seen(session))));
    }
    expect(film.filter((one, i) => one !== film[i - 1])).toEqual([
      "first #f00 | :right #f00",
      "first #00f | :right #00f",
      "first #f00 | :right #f00",
    ]);
  });

  for (const gone of ["main", "right"])
    it(`the viewport ${gone} leaves and comes back during the sleep: nothing shows, then the looks as they are now`, async () => {
      const { session, nav, viewports, crates, made, read } = await play(kept);
      crates.meadow?.spawn({ color: "#0f0" });
      await read();
      await nav.push("cave");
      await read();
      viewports.remove(gone);
      expect(await read()).toBe(gone === "main" ? "first | :right #00f" : "first #00f");
      made["#f00"]?.box.set({ color: "#abc" });
      crates.meadow?.despawn("#0f0");
      viewports.set(gone, gone === "main" ? HALF : RIGHT);
      expect(await read()).toBe("first #00f | :right #00f");
      await nav.back();
      expect(await read()).toBe("first #abc | :right #abc");
      expect(elements(session)).toBe(2);
    });

  it("a viewport that leaves during the sleep and comes back after the wake shows them", async () => {
    const { nav, viewports, read } = await play(kept);
    await nav.push("cave");
    await read();
    viewports.remove("right");
    await nav.back();
    expect(await read()).toBe("first #f00");
    viewports.set("right", RIGHT);
    expect(await read()).toBe("first #f00 | :right #f00");
  });

  it("a viewport that comes while the next scene loads shows the scene in place, alone", async () => {
    const { session, nav, viewports, read } = await play({ ...kept, right: false, names: ["meadow", "cave", "peak"], wait: ["onPreload", "cave"] });
    await nav.push("peak");
    await read();
    const moving = nav.replace("cave");
    expect(await read()).toBe("first");
    viewports.set("right", RIGHT);
    expect(await read()).toBe("first | :right");
    expect(texts(session)).toBe("peak:wall peak:hero");
    gate.free();
    await moving;
    expect(await read()).toBe("first #00f | :right #00f");
  });
});
