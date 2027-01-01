# Camera Integration

`@gwenjs/renderer-html` integrates automatically with `@gwenjs/camera-core` when
both plugins are installed. World-coordinate layers follow the active camera each
frame without any extra setup in entity code.

## How it works

- **Screen layers** (`coordinate: 'screen'` or unset): positions are in CSS pixels
  relative to the viewport — no camera transform applied.
- **World layers** (`coordinate: 'world'`): the outer layer element provides
  viewport sizing/clipping, while its inner camera-transform div receives the CSS
  transform derived from the active `CameraState` each frame: its place, its zoom and its turn.
  Entity slots positioned via `syncWorldPosition(wx, wy)` stay visually correct
  as the camera moves, zooms or turns. A new world slot stays hidden (`visibility: hidden`)
  until its layer gets its first camera transform, so it is never painted at the
  previous camera position.
- **Per-layer viewport binding** (`viewportId`): each layer can declare which viewport
  it belongs to. Screen layers with a `viewportId` are clipped to that viewport's
  region. A layer ends on the same pixel of the screen as its viewport in a canvas
  renderer, also when the page has an odd size.

The plugin reads `cameraManager` and `viewportManager` from the engine, both
provided by the render host, and the pixels of each viewport from `screenService` when
the game has one. It applies the transform of every active
orthographic camera in the `engine:render` hook. A viewport with no active
orthographic camera (no camera provider, no camera for that viewport, an inactive
camera or a perspective one) uses a virtual camera at `(0, 0)` with zoom 1: without
a camera, world `(0, 0)` is at the viewport centre.

### A game that the page stretches

A game can have a size of its own, from a `screenSizeProvider`: 640 by 360 in an element of 320 by 180, for example.
A canvas renderer then stretches its picture to the element. In such a game, a world layer is stretched with the
picture. The content of a screen layer is not: it is in pixels of the page, so a text keeps its size, while
`useScreen()` counts in pixels of the game. The box of a screen layer with a `viewportId` still covers its viewport.

A game with no size of its own takes the one of its element: it is not stretched. This is so too in a `body` that
writes no height, where the game takes the room left in the window.

### Between two steps

With a fixed step (`physicsHz`), a world layer is drawn between the last two steps of
the camera, place, turn and zoom, at most one step late, so the scenery moves evenly on a 120 or
144 Hz screen. A jump of more than a quarter of the view, or a new camera, is drawn at once.
The jump needs the size of the view, so it needs `ScreenPlugin`: `@gwenjs/app` installs it, a
direct registration adds it. At `physicsHz: 0` the layer is drawn at the camera state itself.

Under a camera that moves, use [`handle.follow(entity)`](/api/html-handle#follow-entity) for
what moves with an entity that has a 2D transform: it is drawn between the same two steps. `syncWorldPosition` with
the pose of the last step, from `onUpdate` for example, shakes above 60 Hz. It stays right
for what does not move in the world.

## Setup

**Module system (`gwen.config.ts`):**

```ts build
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [
    rendererHtml({
      layers: {
        world: { order: 10, coordinate: 'world' },
        hud:   { order: 100 },
      },
    }),
  ],
})
```

**Direct plugin registration:**

```ts
import { RenderHostPlugin, ScreenPlugin } from '@gwenjs/renderer-core'
import { HTMLRendererPlugin } from '@gwenjs/renderer-html'

const container = document.body
await engine.use(RenderHostPlugin({ container }))
await engine.use(ScreenPlugin())
engine.use(HTMLRendererPlugin({
  layers: {
    world: { order: 10, coordinate: 'world' },
    hud:   { order: 100 },
  },
}))
```

## Entity code

```ts
import { defineActor, useEntityId } from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'

export const CharacterActor = defineActor(CharacterPrefab, () => {
  const id = useEntityId()
  const handle = useHTML('world', String(id))

  onStart(() => {
    handle.mount('<div class="label">Player</div>')
    // The slot is placed, turned and scaled like the entity's 2D transform on every render.
    // The layer camera transform handles projection — no camera access needed here.
    handle.follow(id)
  })
})
```

The label turns and scales with the character, and turns with the camera. For one that stays straight, see [an element that does not turn](/api/html-handle#an-element-that-does-not-turn).

## Camera transform math

For an orthographic camera with zoom (pixels per world unit: 1 = no zoom, 2 = world
magnified 2×) centered at `(camX, camY)` over a viewport of pixel size `(vpW, vpH)`:

```
layer outer div  (viewport sizing + clipping):
  position: absolute; left/top/width/height → viewport region

layer inner div  (camera transform):
  transform-origin: 0 0
  transform: translate(vpW/2 - camX*px*zoom, vpH/2 - camY*py*zoom) scale(zoom)

layer inner div, for a camera that is turned by `turn` radians (rotation.z):
  transform: translate(vpW/2, vpH/2) rotate(-turn) scale(zoom) translate(-camX*px, -camY*py)

entity slot (syncWorldPosition):
  transform: translate(worldX, worldY)

entity slot (follow):
  transform-origin: 0 0
  transform: translate(worldX, worldY) rotate(rotation) scale(scaleX, scaleY)

A game that the page stretches: scale(elementW / gameW, elementH / gameH) comes first
in the inner div, and the outer div has its four sides multiplied by the same numbers.

Result: screenX = vpW/2 + (worldX - camX*px) * zoom ✓ (px = py = 1 without parallax)
With a turn: screen = (vpW/2, vpH/2) + turned by -turn((world - cam*p) * zoom)
```

A camera that turns makes its world layers turn the other way, about the centre of the viewport,
parallax layers too. Screen layers and the HUD stay as they are. Everything in a world layer turns,
a text too: see [an element that does not turn](/api/html-handle#under-a-camera-that-turns).

Because the inner div carries the camera transform and each entity slot is a child
of that div, `syncWorldPosition` never needs to know about the camera — it simply
sets the slot's world-unit position and CSS composition does the rest.

### Parallax

`px` and `py` are the `parallax` factor of the layer (`{ x, y }`, `1` when unset).
A world layer with `parallax: { x: 0.5, y: 0.5 }` moves by half the camera delta; `0` keeps it still.
Screen layers are never moved. The factor is read on every frame, so `layerManager.setParallax` shows on the next render.

### Migration

Zoom above 1 now magnifies, as in `@gwenjs/renderer-core`. A game that compensated with
`setZoom(1 / x)` now calls `setZoom(x)`. A game that centred its world layer by hand for the
no-camera case can drop that: world `(0, 0)` is at the viewport centre without a camera.

## Viewports

Viewports are declared in `gwen.config.ts` under the `viewports` key — GWEN
registers them automatically at startup, before any renderer plugin runs. You do
not configure viewports in `HTMLRendererPlugin`.

```ts build
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import camera2d from '@gwenjs/camera2d/module'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [camera2d, rendererHtml],
  viewports: {
    main: { x: 0, y: 0, width: 1, height: 1 },
  },
})
```

::: tip Default viewport
If you omit `viewports` entirely, GWEN creates a single fullscreen viewport named
`'main'` automatically. You only need to declare it explicitly when you want more
than one.
:::

For more on viewport layouts, the dynamic `useViewportManager()` API, and how to
bind a camera to a viewport, see the
[Viewports guide](https://gwenjs.github.io/docs/rendering/viewports).

## Split-screen

Bind each layer to its viewport using `viewportId` in `HTMLLayerDef`:

```ts build
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import camera2d from '@gwenjs/camera2d/module'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [
    camera2d,
    rendererHtml({
      layers: {
        world_p1: { order: 10,  coordinate: 'world', viewportId: 'p1' },
        world_p2: { order: 11,  coordinate: 'world', viewportId: 'p2' },
        hud_p1:   { order: 100, viewportId: 'p1' },
        hud_p2:   { order: 101, viewportId: 'p2' },
        overlay:  { order: 200 }, // fullscreen — no viewportId
      },
    }),
  ],
  viewports: {
    p1: { x: 0,   y: 0, width: 0.5, height: 1 },
    p2: { x: 0.5, y: 0, width: 0.5, height: 1 },
  },
})
```

Each world layer clips and transforms itself to its bound viewport's region —
no extra CSS or container setup required.

## Dynamic viewport (minimap)

Add or remove viewports at runtime via `useViewportManager()`. The plugin
reacts immediately via the `viewport:add` and `viewport:remove` hooks:

```ts
// LayoutSystem.ts
import { useViewportManager } from '@gwenjs/renderer-core'
import { defineSystem } from '@gwenjs/core/system'

export const LayoutSystem = defineSystem('LayoutSystem', () => {
  const viewports = useViewportManager()

  // When minimap is toggled on:
  viewports.set('minimap', { x: 0.75, y: 0.75, width: 0.25, height: 0.25 })
  // HTMLPlugin reacts via viewport:add — shows layers bound to 'minimap'

  // When minimap is toggled off:
  viewports.remove('minimap')
  // HTMLPlugin reacts via viewport:remove — clears and hides layers bound to 'minimap'
})
```

## N-player split-screen with layer templates

Use `layerTemplates` to create layers automatically for each viewport added at
runtime. The `{id}` placeholder in the key is replaced by the viewport ID:

```ts build
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import camera2d from '@gwenjs/camera2d/module'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [
    camera2d,
    rendererHtml({
      layers: {
        overlay: { order: 200 }, // global fullscreen layer
      },
      layerTemplates: {
        'world_{id}': { order: 10, coordinate: 'world' },
        'hud_{id}':   { order: 100 },
      },
    }),
  ],
  // Static viewports OR added at runtime via useViewportManager()
  viewports: {
    p1: { x: 0, y: 0, width: 0.5, height: 1 },
  },
})
```

```ts
// PlayerSystem.ts — mount HUD for each player that joins
import { useEngine } from '@gwenjs/core'
import { defineSystem } from '@gwenjs/core/system'
import { useViewportManager } from '@gwenjs/renderer-core'
import { useHTML } from '@gwenjs/renderer-html'

export const PlayerSystem = defineSystem('PlayerSystem', () => {
  const engine = useEngine()
  const viewports = useViewportManager()

  engine.hooks.hook('viewport:add', ({ id }) => {
    // 'world_p2' and 'hud_p2' are now available — mount HUD content
    const hud = useHTML(`hud_${id}`, 'hud-root')
    hud.mount(`<div class="hud">Player ${id}</div>`)
  })

  engine.hooks.hook('viewport:remove', ({ id }) => {
    // Template layers are destroyed automatically — add local cleanup here if needed
  })

  // Player 2 joins — layers 'world_p2' and 'hud_p2' are created instantly
  viewports.set('p2', { x: 0.5, y: 0, width: 0.5, height: 1 })
})
```

## Limitations

- **Perspective cameras (3D):** treated as no camera (virtual camera at `(0, 0)`, zoom 1) —
  CSS cannot represent a perspective projection as a 2D CSS transform.
- **Camera rotation about x or y:** not applied. Only the turn about z is.
