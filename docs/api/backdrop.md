# useTiles() and useScenery()

`useTiles` draws a map of tiles, and `useScenery` a picture that moves with the camera, like a sky or a line of hills. You write no HTML and declare no layer.

```ts build
import { defineScene } from '@gwenjs/core/scene'
import { useScenery, useTiles } from '@gwenjs/renderer-html/backdrop'

const level = { tiles: [0, 0, 0, 2, 1, 1, 1, 1], mapWidthTiles: 4, mapHeightTiles: 2, tileSizePx: 16 }

export const Level = defineScene('level', () => {
  useTiles({
    grid: level,
    image: { kind: 'image', key: 'tiles', url: '/tiles.png' },
    pixelated: true,
  })
  useScenery({
    image: { kind: 'image', key: 'hills', url: '/hills.png' },
    repeat: 'x',
    parallax: [0.5, 0.5],
    order: -1,
  })
})
```

Call them in the factory of a scene, an actor or a system. The fields, the parallax, the collisions of a map and what a wrong map does are the same for every renderer: see [`#gwen/backdrop`](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/api/backdrop.md) in GWEN. This page says what is of this renderer.

## The order on the screen

From back to front:

1. Your layers of order 0 or less.
2. The maps and the scenery, by their `order`.
3. The boxes and the pictures of [`useBox` and `useImage`](/api/visual).
4. The maps and the scenery with `front: true`, by their `order`.
5. Your layers of order 1 or more.

They take no click: it goes to what is under them.

## The viewports

With several viewports, each one shows the maps and the scenery with its own camera. With a `viewportId` in the [options](/api/options#viewportid), they are in this viewport only. It is the rule of the [boxes and pictures](/api/visual#the-layer).

## When the browser empties its canvases

After a restart of the graphics process of the browser, the maps and the scenery are drawn again. This is not proved in Firefox, nor for a restart while the page is hidden.

## What it costs

The maps and the scenery behind the looks share one canvas of the size of the viewport, in pixels of the screen. The ones in front share another one. A side with nothing has no canvas. They are drawn again only when a camera, a size or one of them changes.

For a map of 100 by 40 tiles in 1280 by 720, with a camera that moves, one frame has about 0.3 ms of work more in the page (Chromium, Apple M4 Max). Without a graphics card, the processor fills the canvas: 0.5 ms at density 1, 7 ms at density 2.

## In a kit

A package imports them from `#gwen/backdrop` and names no renderer, like [`useBox`](/api/visual#in-a-kit). When two listed modules implement `#gwen/backdrop`, the game must choose, with `contracts: { backdrop: '@gwenjs/renderer-html' }`.
