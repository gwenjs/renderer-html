import { afterEach, describe, expect, it } from "vitest";
import { crowded, Loop, MOST, NONE, want } from "../src/tint-crowd.js";
import type { Files } from "../src/tint-crowd.js";

const name = (part: string): string => part;

const play = (loop: Loop, parts: string): void => {
  for (const one of parts.split(" ")) loop.next(one, 100);
};
const partsAfter = (parts: string): string => {
  const loop = new Loop();
  play(loop, parts);
  return [...loop.files(name).keys()].sort().join("");
};

describe("the loop of an animation", () => {
  it("is empty until a part is back", () => {
    expect(partsAfter("a b c d")).toBe("");
  });

  it("is whole as soon as its first part is back", () => {
    expect(partsAfter("a b c d a")).toBe("abcd");
  });

  it("has not the parts that were shown once before it", () => {
    expect(partsAfter("s t u v a b c a")).toBe("abc");
  });

  it("has a part that came between two turns for one turn only", () => {
    expect(partsAfter("a b c a b c h a")).toBe("abch");
    expect(partsAfter("a b c a b c h a b c a b c a")).toBe("abc");
  });

  it("is the shorter one once the longer one has ended", () => {
    expect(partsAfter("a b c d e f a b c d e f u v u v u v u v")).toBe("uv");
  });

  it("does not change while it goes there and back", () => {
    const loop = new Loop();
    play(loop, "a b c d e d c b a b c d e d c b a");
    for (const part of "bcdedcbabcdedcba") {
      loop.next(part, 100);
      expect([...loop.files(name).keys()].sort().join("")).toBe("abcde");
    }
  });

  it("is the walk, and not all that was shown, when an attack comes back after a long walk", () => {
    const attack = "s t u v w x";
    const walk = Array.from({ length: 50 }, () => "a b c").join(" ");
    // It counts for one turn, that it made longer.
    expect(partsAfter(`${attack} ${walk} ${attack} a b c a b c a b c a b c a`)).toBe("abc");
    // An attack that is part of the turn counts.
    expect(partsAfter(`a b c a b c a b c ${attack} a b c a b c a b c ${attack} a`)).toBe("abcstuvwx");
  });

  it("says whether the part is back", () => {
    const loop = new Loop();
    play(loop, "a b");
    expect(loop.back).toBe(false);
    loop.next("a", 100);
    expect(loop.back).toBe(true);
    loop.next("c", 100);
    expect(loop.back).toBe(false);
  });

  it("keeps the last 64 parts, no more", () => {
    const run = (count: number): number => {
      const loop = new Loop();
      for (let at = 0; at <= count; at += 1) loop.next(`${at % count}`, 100);
      return loop.files(name).size;
    };
    expect([run(64), run(65)]).toEqual([64, 0]);
  });
});

describe("a crowd", () => {
  const held: Files[] = [];
  let clock = 0;
  const wants = (...files: (readonly [string, number])[]): Files => {
    const all = want(new Map(files), NONE);
    held.push(all);
    return all;
  };
  afterEach(() => {
    for (const files of held.splice(0)) want(NONE, files);
    // The next test does not see this crowd.
    clock += 10_000;
  });

  it("wants more than what is held, not as much", () => {
    wants(["a", MOST]);
    expect(crowded(clock)).toBe(false);
    wants(["b", 1]);
    expect(crowded(clock)).toBe(true);
  });

  it("counts a file once, whatever the number of pictures that want it", () => {
    const first = wants(["a", MOST]);
    wants(["a", MOST]);
    expect(crowded(clock)).toBe(false);
    want(NONE, first);
    held.shift();
    // The other one still wants it.
    wants(["b", 1]);
    expect(crowded(clock)).toBe(true);
  });

  it("ends 4 seconds after less is wanted, and not while nothing asks", () => {
    const much = wants(["a", MOST], ["b", 1]);
    expect(crowded(clock)).toBe(true);
    // A long pause: the same is wanted after it.
    clock += 60_000;
    expect(crowded(clock)).toBe(true);
    held[0] = want(new Map([["a", MOST]]), much);
    expect([crowded(clock + 3999), crowded(clock + 4000)]).toEqual([true, false]);
  });
});
