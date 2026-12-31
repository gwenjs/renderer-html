/** How many times the page enlarges the picture of the game, on each side. `1`: it does not. */
export interface Stretch {
  x: number;
  y: number;
}

export const NONE: Readonly<Stretch> = { x: 1, y: 1 };

/** GWEN rounds the size of a page: up to half a pixel, the two sizes are the same one. */
const ratioOf = (box: number, game: number): number =>
  box > 0 && game > 0 && Math.abs(box - game) > 0.5 ? box / game : 1;

/**
 * The sides of the box that holds the layers: the element without its borders. `clientWidth` is this side
 * rounded, less a scroll bar: it is right alone when the CSS says another thing.
 */
function sidesOf(root: HTMLElement): readonly [width: number, height: number] {
  const css = getComputedStyle(root);
  const sum = (...sides: string[]): number =>
    sides.reduce((all, side) => all + Number.parseFloat(side), 0);
  const inner = css.boxSizing !== "border-box";
  const width = inner
    ? sum(css.width, css.paddingLeft, css.paddingRight)
    : sum(css.width) - sum(css.borderLeftWidth, css.borderRightWidth);
  const height = inner
    ? sum(css.height, css.paddingTop, css.paddingBottom)
    : sum(css.height) - sum(css.borderTopWidth, css.borderBottomWidth);
  return [
    Math.abs(width - root.clientWidth) < 1 ? width : root.clientWidth,
    Math.abs(height - root.clientHeight) < 1 ? height : root.clientHeight,
  ];
}

/**
 * Follows how the page stretches the game to `root`, as it stretches the canvas of another renderer.
 * It measures when a size changes, never for a picture. `changed` is called before the browser paints.
 */
export class StretchWatch {
  readonly now: Stretch = { x: 1, y: 1 };
  private _root: HTMLElement | undefined;
  private _width = 0;
  private _height = 0;
  private _observer: ResizeObserver | undefined;

  watch(root: HTMLElement, changed: (() => void) | undefined): void {
    this._root = root;
    this._measure();
    if (typeof ResizeObserver === "undefined") return;
    this._observer = new ResizeObserver(() => {
      if (this._measure()) changed?.();
    });
    // The border box: it tells a padding that changes too.
    this._observer.observe(root, { box: "border-box" });
  }

  /** The size of the game, in CSS pixels. */
  resize(width: number, height: number): void {
    this._width = width;
    this._height = height;
    this._measure();
  }

  stop(): void {
    this._observer?.disconnect();
    this._observer = this._root = undefined;
  }

  private _measure(): boolean {
    if (this._root === undefined) return false;
    const { x, y } = this.now;
    const [width, height] = sidesOf(this._root);
    this.now.x = ratioOf(width, this._width);
    this.now.y = ratioOf(height, this._height);
    return this.now.x !== x || this.now.y !== y;
  }
}
