# Démarrage rapide

## Installation

```bash
pnpm add @gwenjs/renderer-html
```

## Enregistrement du module

Ajoutez le module dans `gwen.config.ts`. Sans `layers`, le renderer a un seul layer, `main`, à l'ordre 1. Cette config en déclare deux :

```ts build
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [
    rendererHtml({
      layers: {
        background: { order: 0   },   // derrière tout
        hud:        { order: 100 },   // au-dessus de tout
      },
    }),
  ],
})
```

Chaque clé devient un conteneur `<div>` nommé inséré par `LayerManager` dans l'ordre des z-index.

## Marge de la page

Le navigateur met une marge de 8 px autour de la page. Le monde est décalé de 8 px et la page défile. Retirez la marge avec `globalCss` :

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

## Utilisation de base

Appelez `useHTML()` à l'intérieur de `defineActor()`. Le handle est automatiquement démonté lorsque l'acteur est détruit.

```ts
import { defineActor } from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'

export const ScoreActor = defineActor(ScorePrefab, () => {
  // 'score' est une clé fixe — cet acteur est un singleton, un seul slot suffit.
  const hud = useHTML('hud', 'score')

  onStart(() => {
    hud.mount('<div class="score">0</div>')
  })

  onUpdate(() => {
    hud.update({ score: Score.current[entityId] })
  })
})
```

## Enregistrement manuel du plugin

Si vous n'utilisez pas le système de modules, enregistrez le plugin directement :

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
