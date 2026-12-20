import { afterEach, describe, expect, it } from "vitest";
import { closeSessions, inner, openSession } from "./support/host.js";

afterEach(closeSessions);

describe("HTMLLayer — world layer without a camera (real engine)", () => {
  it("a world layer with no camera puts world (0,0) at the viewport centre after the first render", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
  });

  it("a static world layer of a viewport added at runtime is centred at once, without a camera", async () => {
    const { handle, container } = await openSession({
      layers: { world_p2: { order: 10, coordinate: "world", viewportId: "p2" } },
    });
    await handle.advance(1, 1 / 60);
    handle.engine.inject("viewportManager").set("p2", { x: 0, y: 0, width: 0.5, height: 1 });
    // 400 / 2 and 600 / 2, before any further render
    expect(inner(container, "world_p2").style.transform).toBe("translate(200px, 300px) scale(1)");
  });
});
