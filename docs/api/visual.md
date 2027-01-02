# useBox() and useImage()

`useBox` draws a box of one colour at the pose of an actor, and [`useImage`](#useimage) a picture. You write no HTML and declare no layer.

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
| `anchor`  | `[0.5, 0.5]` | The point of the box put on the actor: `[0, 0]` is its top left corner, `[1, 1]` its bottom right one. A number below 0 or above 1 is a point out of the box. |
| `order`   | `0`          | Higher is in front. 0.5 is between 0 and 1. At the same order, the box made last is in front. |
| `opacity` | `1`          | From 0 to 1. |
| `visible` | `true`       | `false` hides the box. |

## useImage()

```ts build
import { defineActor } from '@gwenjs/core/actor'
import { defineScene, onPreload } from '@gwenjs/core/scene'
import { preloadImage, useImage } from '@gwenjs/renderer-html/visual'

const SHEET = { kind: 'image', key: 'hero', url: '/hero.png' } as const

export const Hero = defineActor(() => {
  const body = useImage({ image: SHEET, frame: [0, 0, 16, 24], h: 48, pixelated: true })
  body.set({ frame: [16, 0, 16, 24], flipX: true })
})

export const Level = defineScene('level', () => {
  onPreload(() => preloadImage(SHEET))
})
```

It has `anchor`, `order`, `opacity` and `visible` like a box, and these fields. Only `image` is required.

| Field            | Meaning |
|------------------|---------|
| `image`          | The reference of the file: `kind`, `key` and `url`. |
| `frame`          | `[x, y, w, h]`, the part to draw, in pixels of the file. |
| `w`, `h`         | Size in world units. A side you never give follows the other one, and `set` computes it again. |
| `repeat`         | `[w, h]` in world units: fills the box with copies of this size. |
| `flipX`, `flipY` | Mirrors the picture, copies included. The box does not move. |
| `tint`           | `#rgb` or `#rrggbb`: multiplies the colours. `undefined` takes it off. |
| `pixelated`      | Keeps hard pixels. Fixed for the life of the picture. |

- With no `w` and no `h`, the size is that of the `frame`, or of the whole file: one unit for one pixel. With one side, the other keeps the ratio.
- With `repeat`, a side you never give is that of one copy. The first copy is in the top left corner of the box, and the last ones are cut at its edge: a box smaller than a copy shows one copy, cut. With `frame`, the part is repeated, not the file.
- An SVG with `repeat` is as sharp as the screen, in Safari too, whatever the `width` and the `height` in the file. Two cases stay soft when they are shown with more pixels than the file says, as on most phones: with a `tint` in Safari, and with `frame` in every browser. For these, give the file a `width` and a `height` of 3 times the size of a copy, and keep its `viewBox`, or add one of its old size. Not far above: with a `tint`, Safari draws the whole file again at each move of the camera. In Safari, one copy takes at most 4 million pixels, 16 MB: above, it is softer. With `repeat`, an SVG with an animation stands still on its first moment in Safari: one that fades in stays invisible. It moves without `repeat`.
- With a `tint`, a picture that turns stays as sharp as with no tint. Each colour is rounded once more: 1 or 2 of 255. A pixel of the screen that falls exactly between two pixels of the file can lean to the other one: a few at some angles and zooms, many on a quarter turn. `#fff` is no tint. Safari draws a filter less sharply, so there each tinted picture is painted in a canvas of its own. It takes 4 bytes for each pixel of its part, freed with the tint, and 8 more, once for all the actors that show this part. A picture drawn with fewer pixels than its file has, or with `repeat`, has a CSS filter on its file instead, as sharp. A part that such a small picture shows for the first time is softer for 10 frames, or up to 70 when the parts before it moved on: one that scrolls over new parts all the time stays so. Safari then filters again each time the picture moves or the camera does: with 50 such pictures or more, the game goes under 60 frames a second. So after 10 frames with the same colour, a part of up to 256 by 256 pixels becomes a file in this colour, shared by its actors, and moves at no cost. An animation has one for each of its parts, and the last 16 MB of them stay in memory. When the animations of the page show more than that in a loop, the pictures that move stay in canvases, a little softer. At 60 frames a second, a page can have about 140 such pictures on a Mac M4 Max, and 5 on a slow virtual Mac, when each one shows another part of 256 by 256 pixels every 2 frames: measured in WebKit on 2 January 2027, not measured on an iPhone. The pictures are sharp again 4 seconds after the animations show less. When too much comes back within 20 seconds, as with an attack now and then, they stay soft from one time to the next, and for up to 30 seconds after the last one: they do not go from sharp to soft at each attack. A picture that stops is sharp after 1 second, or after twice the longest pose of its animation, 4 seconds at most. An animation that is new, or that plays once, has no longest pose yet: 4 seconds. These are seconds of the game: a pause does not count. So the pictures that move in a pause menu stay soft until it closes, but only when the moving pictures were already soft as the pause began, or when the menu itself shows too much. In Safari, change the colour of a crowd now and then, not at each frame. A tint still makes some pictures softer there: a GIF, an SVG, and a part of more than 1,024 by 1,024 pixels. With `pixelated`, a picture smaller than its file can keep other pixels than with no tint. An animated WebP or PNG, or a GIF whose address does not end in `.gif`, can stand still while it has a tint. This was measured in WebKit on a Mac, and not tried on a real iPhone.
- After a restart of the graphics process of the browser, a picture with a `tint` is on the screen again, a hidden one too. Measured in WebKit on a Mac. Not proved in Firefox, nor for a restart while the page is hidden.
- In Chromium, a picture with a `tint` is drawn again at each frame as long as the camera turns. Work of the whole browser for one frame (Apple M4 Max): 31 ms for 1,000 tinted pictures, more than the 16.7 ms of a frame at 60 Hz, and 9.7 ms with no tint. For 50 tinted pictures, 3 ms. Once the camera stops, even turned, 0.6 ms for 1,000.
- Nothing is drawn until the file is there. Then the picture shows with the `frame`, the size and the flip it has now. A `set` of another `image` that is not loaded hides the old one at once.
- `preloadImage` loads a file before it is drawn: with `onPreload`, the first frame of the scene shows it. A picture that `@gwenjs/assets` preloaded is the same one, by its `url`: `useImage` and `preloadImage` do not load it again. Two cases differ. When a scene with `assets: "release"` frees it, what draws it keeps it, and the next use loads it again, even after a `preloadImage`. And a loader of the game, given to `createAssetsPlugin({ loaders })` or by `assets:extension`, makes a picture that these functions do not see: they load the file themselves.
- A file that cannot be loaded gives `RENDERER:IMAGE_LOAD_FAILED`: `preloadImage` rejects with it, and `useImage` draws nothing and sends it to `engine.errors`, once for each load, however many actors show the file. The message gives the url of the file. A `data:` url is named short there, as `data:image/png (4022 characters, 3f9a1c)`: its type, its length, and six digits that change with the file. An actor that is gone, or a stopped engine, sends nothing. A picture that failed does not ask again by itself: give it another `image`, or spawn the actor again.
- A server of another origin must send `Access-Control-Allow-Origin`. The browser asks for such a file twice: once for its pixels, once for CSS. `@gwenjs/assets` preloads its pixels only: call `preloadImage` too, or the first frame can miss it.
- An SVG in a `data:` url, which Vite makes of a small file, is painted from a `blob:` address, one for all the actors of the engine. So no element holds the text of the file, and a `set` costs the same for a small and a large one, except with `frame` and `repeat` together. The address is freed when the engine stops, or before, once the file is forgotten and nothing draws it. `@gwenjs/assets` does not make it: call `preloadImage` too, or the first frame can miss the picture. When the `Content-Security-Policy` of the page has an `img-src`, add `blob:` to it. If it has a `default-src` and no `img-src`, add an `img-src` with the sources of `default-src` and `blob:`: `img-src` replaces `default-src` for images. Without `blob:`, the picture is the same and no error is sent, but the browser writes one refusal in its console, and each `set` copies the whole text: with 50 actors and an SVG of 600 KB, 50 to 100 ms for each frame that changes them all.

## Rules

- In development, a colour that is not `#rgb` or `#rrggbb` throws `RENDERER:COLOR_INVALID`.
- The box moves, turns and scales with the drawn pose of its actor. An actor with no transform is at `(0, 0)`: the centre of the screen when there is no camera.
- Nothing is drawn while the actor waits in its pool, while the game pauses it, or while its scene sleeps. Under a modal scene it stays drawn. The box goes away with its actor. A pause made under a modal scene counts when that scene closes.

## In a kit

A package that draws imports `useBox`, `useImage` and `preloadImage` from `#gwen/visual` and names no renderer. The build links it to this one as soon as the game lists its module: there is nothing to set. When another listed module implements `#gwen/visual` too, the game must choose. Without a choice its config is refused, even when nothing imports the entry:

```ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'
import otherRenderer from '@my-scope/other-renderer/module'

export default defineConfig({
  modules: [rendererHtml(), otherRenderer()],
  contracts: { visual: '@gwenjs/renderer-html' },
})
```

## The layer

The renderer makes one world layer, `gwen:visual`, at the first box or picture. Its order is 1, and it is under the layers of order 1 that you declare. A layer of order 0 or less is behind the boxes, like the scene of a canvas renderer at order 0, its default. The boxes take no click.

With several viewports, as in a split screen or with a small map, each box and each picture is in all of them, with the camera of each. The layer `gwen:visual` is the one of the first viewport. Each other viewport has its own, `gwen:visual:<viewport id>`, made when the viewport comes and removed when it leaves. With a `viewportId` in the [options](/api/options#viewportid), they are in this viewport only.

An HTML element is in one place only, so each viewport more needs one more element for each look, and about as much work again. Work of the whole browser for one frame, in Chromium (Apple M4 Max), with one viewport then two: 8.6 and 15.2 ms for 1,000 pictures that move, 1.4 and 2.1 ms for 50. With a `tint`, only a viewport whose camera turns pays for it: for 1,000 pictures, 36 ms in one viewport, 40 ms with a second one that is still, 72 ms when both turn. A file is loaded and tinted once for all the viewports. For a small map that does not need every look, give a `viewportId` in the options, and draw the map with [`useHTML`](/api/) in a layer of its own.

The boxes are compared with the common reference of GWEN, a drawing in a canvas 2D, by its [drawing suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#drawing-suite-drawing): in Chromium, at density 1 and 2. A colour may differ by 24 of 255, and more on the edge of a round or turned box. The suite does not compare the pictures of `useImage` yet.

## Cost

A game that does not import this entry pays less than 100 bytes, and no time. A box that does not move costs no write. Measured in Chromium on a fast desktop (Apple M4 Max), main thread per picture: 1,000 boxes that move take 2.7 ms, and 5,000 take 12.9 ms, most of the 16.7 ms of a picture at 60 Hz. Sorted by `y`, when they pass each other all the time: 6.0 ms for 1,000, but 116 ms for 5,000. The elements are sorted once per picture, and only a box that passes another one is moved in the page. Pictures cost about the same: 2.4 ms for 1,000 that move, 12.2 ms for 5,000. For 1,000, it is 3.9 ms when each one also changes its `frame` ten times a second, and 3.1 ms when each one has a `tint`, which is one SVG filter per picture. A tint costs more when the picture turns: 1,000 that turn take 3.4 ms with no tint, and 9.4 ms with one. With `frame` and `repeat`, each new part of a file is cut and encoded once: this time is not measured.
