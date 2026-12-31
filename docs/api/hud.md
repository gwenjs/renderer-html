# useHudText()

Shows a text in a corner of the screen. You write no HTML and declare no layer.

```ts build
import { defineActor } from '@gwenjs/core/actor'
import { onUpdate } from '@gwenjs/core/system'
import { useHudText } from '@gwenjs/renderer-html/hud'

export const Clock = defineActor(() => {
  const text = useHudText('time', 'top-right')
  let time = 0
  onUpdate((dt) => {
    time += dt
    text.set(`TIME ${Math.floor(time)}`)
  })
})
```

Call it in the factory of an actor, a system or a scene: `useHudText(name, corner)`, where `corner` is `'top-left'` or `'top-right'`. `set` changes the text.

## Rules

- `name` is a name for your CSS, not a key: two actors that ask for `score` have each their text.
- Texts of one corner are stacked, the first made on top.
- The text is shown as you write it: spaces are kept, `\n` starts a line, a long text is not wrapped, and HTML is plain text.
- An empty text takes no place.
- The text goes away with its owner. While its scene sleeps, while its actor waits in its pool, or while the game pauses its owner, it is hidden and takes no place. Under a modal scene it stays shown. A pause made under a modal scene counts when that scene closes. A text made in the `enter` of a `useStates()` state does not see a pause of the actor: it stays shown.
- A click on a text goes to the game under it.

The [HUD suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#hud-suite-hud) of GWEN checks the place and the life of the texts on screenshots: in Chromium, at density 1 and 2.

## Style

White with a dark outline, 22px monospace: it can be read on any background. The default style weighs nothing, so one normal rule of yours wins, wherever your sheet is. Two rules lose: one inside `@layer`, and one with no specificity (`*`, `:where(...)`) in a sheet that comes before.

```css
[data-gwen-hud='score'] {
  color: gold;
}
```

## The layer

The renderer makes one screen layer, `gwen:hud`, at the first text. Its order is 100: a layer of your game with a higher order goes in front, and one with a lower order goes behind. A layer of `layers` at order 100 goes behind too. A layer of `layerTemplates` at order 100 can go in front: give it another order.

The texts are fixed on the screen, not in a viewport: with two viewports or none, they stay in the corners of the whole screen.

## In a kit

A package imports `useHudText` from `#gwen/hud` and names no renderer, like [`useBox`](/api/visual#in-a-kit). When two listed modules implement `#gwen/hud`, the game must choose, with `contracts: { hud: '@gwenjs/renderer-html' }`.
