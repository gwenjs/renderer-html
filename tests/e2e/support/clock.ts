/** The display clock of a page, moved by the test. */
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    __frame?: (ms: number) => Promise<void>;
    __pending?: () => number;
  }
}

/** Own the display clock: one `requestAnimationFrame` round per `__frame(ms)`, nothing in between. */
export async function ownTheClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let now = 1000;
    let id = 0;
    const callbacks = new Map<number, FrameRequestCallback>();
    window.requestAnimationFrame = (callback) => {
      id += 1;
      callbacks.set(id, callback);
      return id;
    };
    window.cancelAnimationFrame = (handle) => {
      callbacks.delete(handle);
    };
    performance.now = () => now;
    const settle = (): Promise<void> =>
      new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(0);
      });
    window.__frame = async (ms) => {
      now += ms;
      const due = [...callbacks.values()];
      callbacks.clear();
      for (const callback of due) callback(now);
      await settle();
      await settle();
    };
    window.__pending = () => callbacks.size;
  });
}
