# useBox()

Draws a box of one colour at the pose of an actor. You write no HTML and declare no layer.

```ts build
import { defineActor, useTransform } from '@gwenjs/core/actor'
import { onUpdate } from '@gwenjs/core/system'
import { useBox } from '@gwenjs/renderer-html/visual'

export const Hero = defineActor(() => {
  const transform = useTransform()
  const body = useBox({ w: 20, h: 40, color: '#c81e5a', anchor: [0.5, 1] })
  onUpdate((dt) => {
    transform.translate(60 * dt, 0)
    body.set({ order: transform.world.y }) // lower on the screen is in front
  })
})
```

Call it in the factory of an actor. One actor can have several boxes. `set` changes only the fields you give.

| Field     | Default      | Meaning |
|-----------|--------------|---------|
| `w`, `h`  | required     | Size in world units. At camera zoom 1, one unit is one CSS pixel. |
| `color`   | required     | `#rgb` or `#rrggbb`. |
| `round`   | `false`      | Draws an ellipse in the box. |
| `anchor`  | `[0.5, 0.5]` | The point of the box put on the actor, from 0 to 1. |
| `order`   | `0`          | Higher is in front. 0.5 is between 0 and 1. At the same order, the box made last is in front. |
| `opacity` | `1`          | From 0 to 1. |
| `visible` | `true`       | `false` hides the box. |

## Rules

- The box moves, turns and scales with the drawn pose of its actor. An actor with no transform is at `(0, 0)`: the centre of the screen when there is no camera.
- Nothing is drawn while the actor waits in its pool or its scene sleeps. Under a modal scene it stays drawn. The box goes away with its actor.

## In a kit

A package that draws imports `useBox` from `#gwen/visual` and names no renderer. The build links it to this one as soon as the game lists its module: there is nothing to set. When another listed module implements `#gwen/visual` too, the game must choose. Without a choice its config is refused, even when nothing imports the entry:

```ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'
import otherRenderer from '@my-scope/other-renderer/module'

export default defineConfig({
  modules: [rendererHtml(), otherRenderer()],
  contracts: { visual: '@gwenjs/renderer-html' },
})
```

`useImage` and `preloadImage` are not in this renderer yet: a game does not build when one of its files, or of its packages, imports them.

## The layer

The renderer makes one world layer, `gwen:visual`, at the first box. Its order is 1, and it is under the layers of order 1 that you declare. A layer of order 0 or less is behind the boxes, like the scene of a canvas renderer at order 0, its default. The boxes take no click.

With several viewports, the boxes are in one of them: the `viewportId` of the [options](/api/options), else the first one.

## Cost

A game that does not import this entry pays less than 100 bytes, and no time. A box that does not move costs no write. Measured in Chromium on a fast desktop (Apple M4 Max), main thread per picture: 1,000 boxes that move take 2.7 ms, and 5,000 take 12.9 ms, most of the 16.7 ms of a picture at 60 Hz. Sorted by `y`, when they pass each other all the time: 6.0 ms for 1,000, but 116 ms for 5,000. The elements are sorted once per picture, and only a box that passes another one is moved in the page.
