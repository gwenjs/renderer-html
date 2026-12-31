/** @file For WebKit: what the tinted animations of the page come back to, and whether it is too much to hold. */

/** The pixels of the files that are held: 4 million, 16 MB. */
export const MOST = 4e6;

/** Files by their name, each with its pixels. */
export type Files = ReadonlyMap<string, number>;
export const NONE: Files = new Map();

/** A part of a picture. `at`: when it was last shown. `gap`: after how many parts it came back, or 0. */
interface Part {
  readonly pixels: number;
  readonly at: number;
  readonly gap: number;
  /** For how many frames it stayed, the last time. */
  held: number;
}

/** The animation of one picture: the parts between two times that the same one shows. */
export class Loop {
  /** The last 64, the oldest first. */
  private readonly _parts = new Map<string, Part>();
  private _now: Part | undefined;
  private _at = 0;
  /** How many parts a turn shows, and how many came since that was found. 0: none is back. */
  private _turn = 0;
  private _age = 0;
  private _count = 0;
  /** The part that shows was there before. */
  back = false;
  /** For how many frames the slowest part of the turn stays. */
  longest = 0;

  /**
   * The picture shows another part. The one before stayed for `held` frames. Gives whether the turn has other
   * parts now. All the pictures of a crowd can come here in one frame: nothing is listed.
   */
  next(name: string, pixels: number, held: number): boolean {
    if (this._now) this._now.held = held;
    this._at += 1;
    const old = this._parts.get(name);
    const gap = old ? this._at - old.at : 0;
    this._now = { pixels, at: this._at, gap, held: old?.held ?? 0 };
    this._parts.delete(name);
    this._parts.set(name, this._now);
    if (this._parts.size > 64)
      for (const oldest of this._parts.keys()) {
        this._parts.delete(oldest);
        break;
      }
    this.back = gap > 0;
    const known = gap > 0 && gap <= this._turn;
    // There and back, a part near an end comes sooner than a turn: the longest wait of the last turn is the turn.
    this._age += 1;
    if (gap > this._turn || this._age >= this._turn) {
      this._turn = gap > this._turn ? gap : this._most("gap");
      this._age = 0;
    }
    return this._recount(known);
  }

  private _recount(known: boolean): boolean {
    const before = this._count;
    this._count = 0;
    for (const { at } of this._parts.values()) if (this._at - at < this._turn) this._count += 1;
    this.longest = this._most("held");
    return !known || this._count !== before;
  }

  private _most(what: "gap" | "held"): number {
    let most = 0;
    for (const part of this._parts.values())
      if (this._at - part.at < this._turn && part[what] > most) most = part[what];
    return most;
  }

  /** The files of the turn, by the name that `nameOf` gives to each part. */
  files(nameOf: (part: string, pixels: number) => string): Files {
    const files = new Map<string, number>();
    for (const [name, { pixels, at }] of this._parts)
      if (this._at - at < this._turn) files.set(nameOf(name, pixels), pixels);
    return files;
  }
}

const numbers = new WeakMap<object, number>();
let count = 0;
/** A short name for a file: its address can hold all its pixels. */
export function numberOf(source: object): number {
  const known = numbers.get(source);
  if (known !== undefined) return known;
  numbers.set(source, (count += 1));
  return count;
}

/** What all the pictures of the page want, and how many of them want each file. */
const wanted = new Map<string, number>();
let sum = 0;

/** A picture wants `files`, and no more the ones that it wanted `before`. Gives `files`. */
export function want(files: Files, before: Files): Files {
  for (const [file, pixels] of files) {
    const users = wanted.get(file) ?? 0;
    wanted.set(file, users + 1);
    if (users === 0) sum += pixels;
  }
  for (const [file, pixels] of before) {
    const users = wanted.get(file) ?? 0;
    if (users > 1) wanted.set(file, users - 1);
    else if (wanted.delete(file)) sum -= pixels;
  }
  return files;
}

let until = 0;

/**
 * Whether the animations of the page want more files than the ones that are held: each file would be made again at
 * each turn. It ends 4 seconds after they want less: one that comes and goes would change the way of all the others.
 */
export function crowded(now = performance.now()): boolean {
  if (sum > MOST) until = now + 4000;
  return now < until;
}
