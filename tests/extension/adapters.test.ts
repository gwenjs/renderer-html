import type { GwenErrorPayload } from "@gwenjs/schema";
import { afterEach, describe, expect, it } from "vitest";
import { closeSessions, openSession } from "../support/host.js";
import type { Session } from "../support/host.js";
import {
  adapterExtension,
  appendingAdapter,
  extensionOf,
  Widget,
  widgetAdapter,
} from "../support/extension.js";

afterEach(closeSessions);

const CODE = "RENDERER_HTML:CONTENT_ADAPTER_FAILED";

/** The slot `key` of the hud layer, on the game path (`renderer:html`), after the first render. */
async function slotOf(
  session: Session,
  key: string,
): Promise<{ mount(c: unknown): void; text(): string; html(): string; unmount(): void }> {
  await session.handle.advance(1, 1 / 60);
  const handle = session.handle.engine.inject("renderer:html").allocateHandle("hud", key);
  const query = () =>
    session.container.querySelector(
      `[data-gwen-layer="renderer:html:hud"] [data-gwen-slot="${key}"]`,
    );
  return {
    mount: (content) => handle.mount(content),
    text: () => query()?.textContent ?? "(no slot)",
    html: () => query()?.innerHTML ?? "(no slot)",
    unmount: () => handle.unmount(),
  };
}

describe("renderer-html content adapters", () => {
  it("an adapter that accepts unknown content renders it into the slot of the game handle", async () => {
    const session = await openSession();
    extensionOf(session.handle.engine);
    await session.handle.engine.use(adapterExtension("fx-a", [widgetAdapter("a")]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("a:hp");
  });

  it("adapters are tried in registration order and the first one that accepts wins", async () => {
    const session = await openSession();
    extensionOf(session.handle.engine);
    const first = widgetAdapter("a");
    const second = widgetAdapter("a");
    await session.handle.engine.use(adapterExtension("fx-one", [first]));
    await session.handle.engine.use(adapterExtension("fx-two", [second]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(first.asked.length).toBe(1);
    expect(second.asked.length).toBe(0);
    const other = widgetAdapter("b");
    await session.handle.engine.use(adapterExtension("fx-three", [other]));
    slot.mount(new Widget("b", "mp"));
    expect([first.asked.length, second.asked.length, other.asked.length]).toEqual([2, 1, 1]);
    expect(slot.text()).toBe("b:mp");
  });

  it("an adapter beats the renderFn option for the content it accepts, and renderFn renders the rest", async () => {
    const session = await openSession({
      renderFn: (content, container) => {
        container.textContent = `render:${String(content)}`;
        return () => undefined;
      },
    });
    extensionOf(session.handle.engine);
    await session.handle.engine.use(adapterExtension("fx-a", [widgetAdapter("a")]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("a:hp");
    slot.mount(new Widget("z", "xp"));
    expect(slot.text()).toBe("render:widget:xp");
  });

  it("the cleanup returned by an adapter runs on unmount and when the slot is mounted again", async () => {
    const session = await openSession();
    extensionOf(session.handle.engine);
    const adapter = widgetAdapter("a");
    await session.handle.engine.use(adapterExtension("fx-a", [adapter]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "one"));
    slot.mount(new Widget("a", "two"));
    expect(adapter.removed).toEqual(["one"]);
    slot.unmount();
    expect(adapter.removed).toEqual(["one", "two"]);
  });

  it("string and HTMLElement content never reach an adapter", async () => {
    const session = await openSession();
    extensionOf(session.handle.engine);
    const adapter = widgetAdapter("a");
    await session.handle.engine.use(adapterExtension("fx-a", [adapter]));
    const slot = await slotOf(session, "label");
    slot.mount("<i>text</i>");
    expect(slot.html()).toBe("<i>text</i>");
    const element = document.createElement("b");
    slot.mount(element);
    expect(slot.html()).toBe("<b></b>");
    expect(adapter.asked.length).toBe(0);
    slot.mount(new Widget("a", "hp"));
    expect(adapter.asked.length).toBe(1);
  });

  it("a throwing content adapter is reported with its owner and removed", async () => {
    const session = await openSession();
    const service = extensionOf(session.handle.engine);
    const events: GwenErrorPayload[] = [];
    session.handle.engine.errors.on((event) => {
      events.push(event);
    });
    const broken = {
      accepts: () => true,
      mount: (): (() => void) => {
        throw new Error("boom");
      },
    };
    await session.handle.engine.use(adapterExtension("fx-broken", [broken]));
    expect(service.registrations).toBe(1);
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(events.map((event) => [event.code, event.target?.name])).toEqual([[CODE, "fx-broken"]]);
    expect(service.registrations).toBe(0);
    expect(slot.text()).toBe("widget:hp");
  });

  it("an adapter that throws in accepts is reported, removed, and the next adapter still renders", async () => {
    const session = await openSession();
    const service = extensionOf(session.handle.engine);
    const events: GwenErrorPayload[] = [];
    session.handle.engine.errors.on((event) => {
      events.push(event);
    });
    const broken = {
      accepts: (): boolean => {
        throw new Error("boom");
      },
      mount: (): (() => void) => () => undefined,
    };
    await session.handle.engine.use(adapterExtension("fx-broken", [broken]));
    await session.handle.engine.use(adapterExtension("fx-good", [widgetAdapter("a")]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("a:hp");
    expect(events.map((event) => [event.code, event.target?.name])).toEqual([[CODE, "fx-broken"]]);
    expect(service.registrations).toBe(1);
  });

  it("an adapter that writes and then throws leaves the slot clean for the fallback", async () => {
    const session = await openSession({
      renderFn: (content, container) => {
        container.append(document.createTextNode(`render:${String(content)}`));
        return () => undefined;
      },
    });
    extensionOf(session.handle.engine);
    const messy = {
      accepts: () => true,
      mount: (_content: unknown, container: HTMLElement): (() => void) => {
        container.textContent = "half";
        throw new Error("boom");
      },
    };
    await session.handle.engine.use(adapterExtension("fx-messy", [messy]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("render:widget:hp");
  });

  it("an adapter that writes and then throws leaves nothing next to the output of the next adapter", async () => {
    const session = await openSession();
    const service = extensionOf(session.handle.engine);
    const events: GwenErrorPayload[] = [];
    session.handle.engine.errors.on((event) => {
      events.push(event);
    });
    const messy = {
      accepts: () => true,
      mount: (_content: unknown, container: HTMLElement): (() => void) => {
        container.textContent = "half";
        throw new Error("boom");
      },
    };
    await session.handle.engine.use(adapterExtension("fx-messy", [messy]));
    await session.handle.engine.use(adapterExtension("fx-good", [appendingAdapter("a")]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("a:hp");
    expect(events.map((event) => [event.code, event.target?.name])).toEqual([[CODE, "fx-messy"]]);
    expect(service.registrations).toBe(1);
  });

  it("registrations counts the live adapters and returns to 0 after each disposer", async () => {
    const session = await openSession();
    const service = extensionOf(session.handle.engine);
    const offA = service.contentAdapters.register("fx-a", widgetAdapter("a"));
    const offB = service.contentAdapters.register("fx-b", widgetAdapter("b"));
    expect(service.registrations).toBe(2);
    offA();
    offA();
    expect(service.registrations).toBe(1);
    offB();
    expect(service.registrations).toBe(0);
  });

  it("removing the extension disposes its adapters and later mounts take the fallback", async () => {
    const session = await openSession();
    const service = extensionOf(session.handle.engine);
    await session.handle.engine.use(adapterExtension("fx-a", [widgetAdapter("a")]));
    const slot = await slotOf(session, "label");
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("a:hp");
    await session.handle.engine.unuse("fx-a");
    expect(service.registrations).toBe(0);
    slot.mount(new Widget("a", "hp"));
    expect(slot.text()).toBe("widget:hp");
  });

  it("two engines render with their own adapters", async () => {
    const one = await openSession();
    const two = await openSession();
    extensionOf(one.handle.engine);
    await one.handle.engine.use(adapterExtension("fx-a", [widgetAdapter("a")]));
    const slotOne = await slotOf(one, "label");
    const slotTwo = await slotOf(two, "label");
    slotOne.mount(new Widget("a", "hp"));
    slotTwo.mount(new Widget("a", "hp"));
    expect([slotOne.text(), slotTwo.text()]).toEqual(["a:hp", "widget:hp"]);
  });
});
