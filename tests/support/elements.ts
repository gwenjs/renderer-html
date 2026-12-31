/** The element that a test looks for, with the type of an HTML element. Another value is an error. */
export function htmlElement(found: unknown): HTMLElement {
  if (!(found instanceof HTMLElement)) throw new Error(`not an HTML element: ${String(found)}`);
  return found;
}
