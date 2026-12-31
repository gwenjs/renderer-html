import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Crowd, Loop, MOST, NONE, want } from "../src/tint-crowd.js";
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

  /** Each part with the seconds for which it stays. */
  const longest = (loop: Loop, shown: readonly (readonly [part: string, seconds: number])[]): number => {
    for (const [part, seconds] of shown) {
      loop.next(part, 100);
      loop.left(seconds);
    }
    return loop.longest();
  };

  it("has the longest pose of its turns, whatever the last one was", () => {
    const loop = new Loop();
    const turn = [["a", 0.1], ["b", 2], ["c", 0.1]] as const;
    const short = [["a", 0.1], ["b", 0.1], ["c", 0.1]] as const;
    expect(longest(loop, [...turn, ...turn, ...turn])).toBe(2);
    expect(longest(loop, [...short, ...short])).toBe(2);
  });

  it("forgets the longest pose with the animation, and does not have it again when it comes back", () => {
    const loop = new Loop();
    const [a, b] = [["a", 2], ["b", 0.1]] as const;
    longest(loop, [a, b, a, b, a, b]);
    expect(longest(loop, [["x", 0.1], ["y", 0.1], ["x", 0.1], ["y", 0.1]])).toBe(0.1);
    expect(longest(loop, [["a", 0.1], b])).toBe(0.1);
  });
});

describe("a crowd", () => {
  const held: Files[] = [];
  let crowd = new Crowd();
  const wants = (...files: (readonly [string, number])[]): Files => {
    const all = want(new Map(files), NONE);
    held.push(all);
    return all;
  };
  /** Wants too much at each of these times, and less after it. */
  const comes = (...times: readonly number[]): void => {
    for (const time of times) {
      const much = want(new Map([["much", MOST + 1]]), NONE);
      crowd.counts(time);
      want(NONE, much);
    }
  };
  beforeEach(() => void (crowd = new Crowd()));
  afterEach(() => {
    for (const files of held.splice(0)) want(NONE, files);
  });

  it("wants more than what is held, not as much", () => {
    wants(["a", MOST]);
    expect(crowd.counts(0)).toBe(false);
    wants(["b", 1]);
    expect(crowd.counts(0)).toBe(true);
  });

  it("counts a file once, whatever the number of pictures that want it", () => {
    const first = wants(["a", MOST]);
    wants(["a", MOST]);
    expect(crowd.counts(0)).toBe(false);
    want(NONE, first);
    held.shift();
    // The other one still wants it.
    wants(["b", 1]);
    expect(crowd.counts(0)).toBe(true);
  });

  it("ends 4 seconds after less is wanted, and not while nothing asks", () => {
    const much = wants(["a", MOST], ["b", 1]);
    expect(crowd.counts(0)).toBe(true);
    // A long time with no picture that moves: the same is wanted after it.
    expect(crowd.counts(60)).toBe(true);
    held[0] = want(new Map([["a", MOST]]), much);
    expect([crowd.counts(63.9), crowd.counts(64)]).toEqual([true, false]);
  });

  it("waits for the next one when it came back, for half as long again as the time between the two", () => {
    comes(0, 10);
    expect([crowd.counts(24.9), crowd.counts(25)]).toEqual([true, false]);
    // A shorter time does not make the wait shorter.
    comes(26, 27);
    expect([crowd.counts(50.9), crowd.counts(51)]).toEqual([true, false]);
  });

  it("waits for 30 seconds at most, and for 4 when it came back after 20", () => {
    comes(0, 19.99);
    expect([crowd.counts(49.9), crowd.counts(50)]).toEqual([true, false]);
    comes(100, 120);
    expect([crowd.counts(123.9), crowd.counts(124)]).toEqual([true, false]);
  });

  it("is the one of its game: another one has its own time", () => {
    const other = new Crowd();
    comes(100);
    expect([crowd.counts(101), other.counts(101)]).toEqual([true, false]);
  });
});
