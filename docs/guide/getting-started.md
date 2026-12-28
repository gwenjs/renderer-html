# Getting Started

## Installation

```bash
pnpm add @gwenjs/renderer-html
```

## Module registration

Add the module in `gwen.config.ts`. Without `layers`, the renderer has one layer, `main`, at order 1. This config declares two:

```ts build
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [
    rendererHtml({
      layers: {
        background: { order: 0   },   // behind everything
        hud:        { order: 100 },   // above everything
      },
    }),
  ],
})
```

Each key becomes a named `<div>` container inserted by `LayerManager` in z-index order.

## Page margin

The browser puts an 8 px margin around the page. The world is shifted by 8 px and the page scrolls. Remove the margin with `globalCss`:

```ts build
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  globalCss: ['./src/styles/reset.css'],
  modules: [rendererHtml({ layers: { hud: { order: 100 } } })],
})
```

```css
/* src/styles/reset.css */
body {
  margin: 0;
}
```

## Basic usage

Call `useHTML()` inside `defineActor()`. The handle is automatically unmounted when the actor is destroyed.

```ts
import { defineActor } from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'

export const ScoreActor = defineActor(ScorePrefab, () => {
  // 'score' is a fixed key — this actor is a singleton, only one slot needed.
  const hud = useHTML('hud', 'score')

  onStart(() => {
    hud.mount('<div class="score">0</div>')
  })

  onUpdate(() => {
    hud.update({ score: Score.current[entityId] })
  })
})
```

## Manual plugin registration

If you are not using the module system, register the plugin directly:

```ts
import { createEngine } from '@gwenjs/core'
import { RenderHostPlugin } from '@gwenjs/renderer-core'
import { HTMLRendererPlugin } from '@gwenjs/renderer-html'

const engine = await createEngine()
const container = document.body
await engine.use(RenderHostPlugin({ container }))
await engine.use(HTMLRendererPlugin({
  layers: {
    hud: { order: 100 },
  },
}))
engine.start()
```
