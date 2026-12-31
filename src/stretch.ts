/** How the page enlarges the picture of the game, on each side. */
export interface Stretch {
  /** `1`: this side is not stretched. */
  x: number;
  y: number;
  /** What comes first in the transform of a world layer. Empty when no side is stretched. */
  css: string;
}

export const NONE: Readonly<Stretch> = { x: 1, y: 1, css: "" };

/** GWEN rounds the size of a page: up to half a pixel, the two sizes are the same one. */
const ratioOf = (box: number, game: number): number =>
  box > 0 && game > 0 && Math.abs(box - game) > 0.5 ? box / game : 1;

const sum = (...lengths: string[]): number =>
  lengths.reduce((all, length) => all + (Number.parseFloat(length) || 0), 0);

/**
 * `body` writes a height: without its content, it is still taller than its padding. While it writes none,
 * GWEN does not take its height for the game, but the room it has in the window.
 */
function writesHeight(body: HTMLElement, css: CSSStyleDeclaration): boolean {
  const { contain } = body.style;
  body.style.contain = "size";
  const writes = body.clientHeight > Math.ceil(sum(css.paddingTop, css.paddingBottom));
  body.style.contain = contain;
  // Laid out again now: an observer would see the size without the content, then tell an error of the page.
  void body.clientHeight;
  return writes;
}

/**
 * The sides of the box that holds the layers: the element without its borders. `clientWidth` is this side
 * rounded, less a scroll bar: it is right alone when the CSS says another thing.
 */
function sidesOf(root: HTMLElement): readonly [width: number, height: number] {
  const css = getComputedStyle(root);
  const borders = [
    sum(css.borderLeftWidth, css.borderRightWidth),
    sum(css.borderTopWidth, css.borderBottomWidth),
  ] as const;
  const barred =
    root.offsetWidth - borders[0] - root.clientWidth >= 1 ||
    root.offsetHeight - borders[1] - root.clientHeight >= 1;
  // The layers still have the size of the last ratio. The scroll bars that they make do not count.
  const layers = barred ? root.querySelectorAll<HTMLElement>(":scope > [data-gwen-layer]") : [];
  const put = Array.from(layers, ({ style }) => {
    const { position } = style;
    style.position = "fixed";
    return () => (style.position = position);
  });
  const { clientWidth, clientHeight } = root;
  const inner = css.boxSizing !== "border-box";
  const width = sum(css.width) + (inner ? sum(css.paddingLeft, css.paddingRight) : -borders[0]);
  const height = sum(css.height) + (inner ? sum(css.paddingTop, css.paddingBottom) : -borders[1]);
  const written = root !== document.body || writesHeight(root, css);
  for (const back of put) back();
  return [
    Math.abs(width - clientWidth) < 1 ? width : clientWidth,
    !written ? 0 : Math.abs(height - clientHeight) < 1 ? height : clientHeight,
  ];
}

/**
 * Follows how the page stretches the game to `root`, as it stretches the canvas of another renderer.
 * It measures when a size changes, never for a picture. `changed` is called before the browser paints.
 */
export class StretchWatch {
  readonly now: Stretch = { ...NONE };
  private _root: HTMLElement | undefined;
  private _width = 0;
  private _height = 0;
  private _changed: (() => void) | undefined;
  private readonly _observers: ResizeObserver[] = [];

  watch(root: HTMLElement, changed: (() => void) | undefined): void {
    this._root = root;
    this._changed = changed;
    this._measure();
    if (typeof ResizeObserver === "undefined") return;
    // The first one tells a padding that changes alone, the other one a border or a scroll bar.
    for (const box of ["border-box", "content-box"] as const) {
      const observer = new ResizeObserver(() => this._measure());
      observer.observe(root, { box });
      this._observers.push(observer);
    }
  }

  /** The size of the game, in CSS pixels. GWEN can tell it after the observer saw the new root, or before. */
  resize(width: number, height: number): void {
    this._width = width;
    this._height = height;
    this._measure();
  }

  stop(): void {
    for (const observer of this._observers.splice(0)) observer.disconnect();
    this._root = this._changed = undefined;
  }

  private _measure(): void {
    if (this._root === undefined) return;
    const [width, height] = sidesOf(this._root);
    const x = ratioOf(width, this._width);
    const y = ratioOf(height, this._height);
    if (this.now.x === x && this.now.y === y) return;
    this.now.x = x;
    this.now.y = y;
    this.now.css = x === 1 && y === 1 ? "" : `scale(${x}, ${y}) `;
    this._changed?.();
  }
}
