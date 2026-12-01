import { onCleanup } from "@gwenjs/core";
import { definePlugin } from "@gwenjs/kit/plugin";
import { afterEach, describe, expect, it } from "vitest";
import { RENDERER_HTML_PLUGIN_NAME } from "../../src/extension.js";
import { HTMLRendererPlugin } from "../../src/html-plugin.js";
import { closeSessions, LAYERS, openSession } from "../support/host.js";
import { adapterExtension, extensionOf, Widget, widgetAdapter } from "../support/extension.js";

afterEach(closeSessions);

describe("renderer-html extension lifecycle", () => {
  it("the swap order of a hot replace (extension out, renderer-html out, renderer-html in, extension in) keeps the adapter working", async () => {
    const { handle, container } = await openSession();
    extensionOf(handle.engine);
    const extension = adapterExtension("fx-a", [widgetAdapter("a")]);
    await handle.engine.use(extension);
    await handle.engine.unuse("fx-a");
    await handle.engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    await handle.engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    await handle.engine.use(extension);
    expect(extensionOf(handle.engine).registrations).toBe(1);
    await handle.advance(1, 1 / 60);
    handle.engine
      .inject("renderer:html")
      .allocateHandle("hud", "label")
      .mount(new Widget("a", "hp"));
    const slot = container.querySelector(
      '[data-gwen-layer="renderer:html:hud"] [data-gwen-slot="label"]',
    );
    expect(slot?.textContent).toBe("a:hp");
  });

  it("a registration left behind by a removed renderer-html is gone once it is installed again", async () => {
    const { handle } = await openSession();
    extensionOf(handle.engine).contentAdapters.register("leak", widgetAdapter("a"));
    expect(extensionOf(handle.engine).registrations).toBe(1);
    await handle.engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    await handle.engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    expect(extensionOf(handle.engine).registrations).toBe(0);
  });

  it("stop() tears the extension down before renderer-html and leaves no registration behind", async () => {
    const { handle } = await openSession();
    extensionOf(handle.engine);
    const seen: Array<{ provided: boolean; registrations: number }> = [];
    const probe = definePlugin({ provides: [] }, () => ({
      name: "fx-probe",
      requires: {
        plugins: [{ name: "@gwenjs/renderer-html", extensionApi: { major: 1, minor: 0 } }],
      },
      setup(host) {
        const service = host.inject("renderer-html:extension");
        const dispose = service.contentAdapters.register("fx-probe", widgetAdapter("a"));
        onCleanup(() => {
          seen.push({
            provided: host.tryInject("renderer-html:extension") !== undefined,
            registrations: service.registrations,
          });
          dispose();
        });
      },
    }));
    await handle.engine.use(probe());
    const service = extensionOf(handle.engine);
    await handle.engine.stop();
    expect(seen).toEqual([{ provided: true, registrations: 1 }]);
    expect(service.registrations).toBe(0);
  });
});
