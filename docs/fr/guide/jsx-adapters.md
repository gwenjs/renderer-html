# Adaptateurs JSX

Par défaut, `handle.mount()` accepte des chaînes de caractères et des instances `HTMLElement`. Pour monter des nœuds JSX ou VDOM depuis un framework (React, Preact, Solid…), branchez un adaptateur :

- avec le module (`gwen.config.ts`) : un adaptateur de contenu, enregistré par un petit plugin dans `src/plugins/` ;
- sans le module (`engine.use(HTMLRendererPlugin(...))`) : l'option `renderFn` du plugin.

Une fonction n'est pas une option du module : `rendererHtml({ ... })` ne prend que `layers`, `layerTemplates`, `viewportId` et `freezeCoveredUi`.

::: tip Plugin Vite requis
L'adaptateur gère uniquement le montage au runtime. Pour utiliser la syntaxe JSX dans le code des acteurs, le plugin Vite du framework doit également être enregistré afin que les fichiers `.tsx` soient transformés au build.

Ajoutez-le via le champ `vite` dans `gwen.config.ts` :

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'
import react from '@vitejs/plugin-react'

export default defineConfig({
  modules: [
    rendererHtml({
      layers: { hud: { order: 100 } },
    }),
  ],
  vite: {
    plugins: [react()],
  },
})
```

Plugins disponibles : `@vitejs/plugin-react`, `@preact/preset-vite`, `vite-plugin-solid`, etc.
:::

## Avec le module : un adaptateur de contenu

Un adaptateur de contenu dit quel contenu il rend (`accepts`) et le rend (`mount`). `mount` retourne la fonction de nettoyage, appelée lors de `handle.unmount()` et avant le `mount()` suivant. Le renderer expose le registre des adaptateurs sur le service `renderer-html:extension` (voir [Étendre renderer-html](./extending)).

Chaque fichier de `src/plugins/` est installé après les plugins des modules. Son export par défaut est une fabrique de plugin, appelée sans argument :

```ts
// src/plugins/react-html.ts
import { isValidElement } from 'react'
import { createRoot } from 'react-dom/client'
import { definePlugin } from '@gwenjs/kit/plugin'
import type { HtmlContentAdapter } from '@gwenjs/renderer-html/extension'

const reactAdapter: HtmlContentAdapter = {
  accepts: (content) => isValidElement(content),
  mount(content, container) {
    const root = createRoot(container)
    root.render(isValidElement(content) ? content : null)
    return () => root.unmount()
  },
}

export default definePlugin({ provides: [] }, () => {
  let dispose: (() => void) | undefined
  return {
    name: 'react-html-adapter',
    requires: {
      plugins: [{ name: '@gwenjs/renderer-html', extensionApi: { major: 1, minor: 0 } }],
    },
    setup(engine) {
      const html = engine.inject('renderer-html:extension')
      dispose = html.contentAdapters.register('react-html-adapter', reactAdapter)
    },
    teardown() {
      dispose?.()
      dispose = undefined
    },
  }
})
```

Les adaptateurs sont essayés dans l'ordre d'enregistrement ; le premier qui accepte le contenu gagne. Un adaptateur qui lève une erreur est signalé sur `engine.errors` avec `RENDERER_HTML:CONTENT_ADAPTER_FAILED`, puis retiré. Quand une navigation quitte une scène, le nettoyage d'un contenu d'un layer monde s'exécute au début de l'image suivante ; s'il lève une erreur, elle est signalée comme `RENDERER_HTML:CONTENT_CLEANUP_FAILED`.

## Sans le module : renderFn

### Qu'est-ce que FrameworkRenderFn

```ts
type FrameworkRenderFn = (content: unknown, container: HTMLElement) => () => void
//                                                                      └── fonction de nettoyage
```

L'adaptateur reçoit l'élément framework et le conteneur du slot. Il doit retourner une fonction de nettoyage appelée lors de `handle.unmount()`.

### Exemple React

```ts
import { createRoot } from 'react-dom/client'
import { HTMLRendererPlugin } from '@gwenjs/renderer-html'
import type { FrameworkRenderFn } from '@gwenjs/renderer-html'

const reactAdapter: FrameworkRenderFn = (content, container) => {
  const root = createRoot(container)
  root.render(content as React.ReactNode)
  return () => root.unmount()
}

await engine.use(HTMLRendererPlugin({
  layers: { hud: { order: 100 } },
  renderFn: reactAdapter,
}))
```

Puis dans le code de l'acteur :

```tsx
import { useHTML } from '@gwenjs/renderer-html'

const hud = useHTML('hud', String(entityId))

onStart(() => {
  hud.mount(<HealthBar max={100} />)
})

onUpdate(() => {
  hud.mount(<HealthBar current={Health.current[entityId]} max={100} />)
})
```

### Exemple Preact

```ts
import { render, h } from 'preact'
import type { FrameworkRenderFn } from '@gwenjs/renderer-html'

const preactAdapter: FrameworkRenderFn = (content, container) => {
  render(content as preact.VNode, container)
  return () => render(null, container)
}
```

## Contenu sans adaptateur

Lorsqu'aucun adaptateur n'accepte le contenu et qu'aucun `renderFn` n'est fourni, passer un non-string/non-HTMLElement à `handle.mount()` se replie sur `String(content)` en tant qu'innerHTML. C'est intentionnel pour les scénarios de templating simple où aucun framework n'est nécessaire.
