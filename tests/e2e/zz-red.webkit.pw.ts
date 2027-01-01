import { expect, test } from "@playwright/test";

test("fails on purpose, 65 seconds after the start", async () => {
  test.setTimeout(90_000);
  await new Promise((done) => setTimeout(done, 65_000));
  expect(1).toBe(2);
});
