/** A turn for CSS. In degrees, a quarter turn is exact: in radians, it takes 1/16 of the pixel next to each one. */
export function turnOf(radians: number): string {
  const quarters = radians / (Math.PI / 2);
  const near = Math.round(quarters);
  return `rotate(${Math.abs(quarters - near) < 1e-6 ? `${near * 90}deg` : `${radians}rad`})`;
}
