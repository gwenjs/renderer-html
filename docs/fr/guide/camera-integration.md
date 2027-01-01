# Intégration de la caméra

`@gwenjs/renderer-html` s'intègre automatiquement avec `@gwenjs/camera-core`
lorsque les deux plugins sont installés. Les layers en coordonnées monde suivent
la caméra active à chaque frame sans configuration supplémentaire dans le code
des entités.

## Fonctionnement

- **Layers écran** (`coordinate: 'screen'` ou non défini) : les positions sont en
  pixels CSS relatifs au viewport — aucune transformation caméra n'est appliquée.
- **Layers monde** (`coordinate: 'world'`) : l'élément layer reçoit une transformation
  CSS dérivée du `CameraState` actif à chaque frame : sa position, son zoom et sa rotation. Les slots
  d'entités positionnés via `syncWorldPosition(wx, wy)` restent visuellement corrects
  quand la caméra se déplace, change de zoom ou tourne. Un nouveau slot monde reste caché
  (`visibility: hidden`) jusqu'à la première transformation caméra de son layer : il
  n'est jamais peint à la position de la caméra précédente.
- **Binding viewport par layer** (`viewportId`) : chaque layer peut déclarer le
  viewport auquel il appartient. Les layers écran avec un `viewportId` sont découpés
  à la région de ce viewport. Un layer finit sur le même pixel de l'écran que son viewport
  dans un renderer canvas, même quand la page a une taille impaire.

Le plugin lit `cameraManager` et `viewportManager` depuis le moteur, fournis par
l'hôte de rendu, et les pixels de chaque viewport depuis `screenService` quand le jeu en
a un. Il applique la transformation de chaque caméra orthographique
active dans le hook `engine:render`. Un viewport sans caméra orthographique active
(pas de fournisseur de caméra, pas de caméra pour ce viewport, caméra inactive ou
perspective) utilise une caméra virtuelle en `(0, 0)` avec zoom 1 : sans caméra,
le monde `(0, 0)` est au centre du viewport.

### Un jeu que la page étire

Un jeu peut avoir sa propre taille, donnée par un `screenSizeProvider` : 640 par 360 dans un élément de 320 par 180,
par exemple. Un renderer canvas étire alors son image jusqu'à l'élément. Dans un tel jeu, un layer monde est étiré avec
l'image. Le contenu d'un layer écran ne l'est pas : il est en pixels de la page, donc un texte garde sa taille, alors que
`useScreen()` compte en pixels du jeu. Le cadre d'un layer écran avec un `viewportId` couvre toujours son viewport.

Un jeu sans taille à lui prend celle de son élément : il n'est pas étiré. C'est vrai aussi dans un `body` qui n'écrit pas
de hauteur, où le jeu prend la place qui reste dans la fenêtre.

### Entre deux pas

Avec un pas fixe (`physicsHz`), un layer monde est dessiné entre les deux derniers pas de
la caméra, position, rotation et zoom, avec au plus un pas de retard : le décor avance régulièrement
sur un écran à 120 ou 144 Hz. Un saut de plus d'un quart de la vue, ou une nouvelle caméra,
est dessiné tout de suite. Le saut demande la taille de la vue, donc `ScreenPlugin` :
`@gwenjs/app` l'installe, un enregistrement direct l'ajoute. À `physicsHz: 0`, le layer est
dessiné à l'état même de la caméra.

Sous une caméra qui bouge, utilisez [`handle.follow(entity)`](/fr/api/html-handle#follow-entity)
pour ce qui bouge avec une entité qui a un transform 2D : il est dessiné entre les deux mêmes pas.
`syncWorldPosition` avec la pose du dernier pas, depuis `onUpdate` par exemple, tremble
au-dessus de 60 Hz. Il reste juste pour ce qui ne bouge pas dans le monde.

## Configuration

**Système de modules (`gwen.config.ts`) :**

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
      viewportId: 'main', // optionnel — utilise le premier viewport enregistré par défaut
    }),
  ],
})
```

**Enregistrement direct du plugin :**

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
  viewportId: 'main', // optionnel — utilise le premier viewport enregistré par défaut
}))
```

## Code des entités

```ts
import { defineActor, useEntityId } from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'

export const CharacterActor = defineActor(CharacterPrefab, () => {
  const id = useEntityId()
  const handle = useHTML('world', String(id))

  onStart(() => {
    handle.mount('<div class="label">Joueur</div>')
    // Le slot est placé, tourné et mis à l'échelle comme le transform 2D de l'entité à chaque rendu.
    // La transformation caméra du layer gère la projection.
    handle.follow(id)
  })
})
```

L'étiquette tourne et change d'échelle avec le personnage, et tourne avec la caméra. Pour une étiquette droite, voir [un élément qui ne tourne pas](/fr/api/html-handle#un-element-qui-ne-tourne-pas).

## Mathématiques de la transformation caméra

Pour une caméra orthographique avec zoom (pixels par unité monde : 1 = pas de zoom, 2 = monde
agrandi ×2) centrée en
`(camX, camY)` sur un viewport de taille `(vpW, vpH)` en pixels :

```
div extérieure du layer  (dimensionnement + découpe du viewport) :
  position: absolute; left/top/width/height → région du viewport

div intérieure du layer  (transformation caméra) :
  transform-origin: 0 0
  transform: translate(vpW/2 - camX*px*zoom, vpH/2 - camY*py*zoom) scale(zoom)

div intérieure du layer, pour une caméra tournée de `turn` radians (rotation.z) :
  transform: translate(vpW/2, vpH/2) rotate(-turn) scale(zoom) translate(-camX*px, -camY*py)

slot d'entité (syncWorldPosition) :
  transform: translate(worldX, worldY)

slot d'entité (follow) :
  transform-origin: 0 0
  transform: translate(worldX, worldY) rotate(rotation) scale(scaleX, scaleY)

Un jeu que la page étire : scale(elementW / gameW, elementH / gameH) vient en premier
dans la div intérieure, et les quatre côtés de la div extérieure sont multipliés par ces nombres.

Résultat : screenX = vpW/2 + (worldX - camX*px) * zoom ✓ (px = py = 1 sans parallax)
Avec une rotation : screen = (vpW/2, vpH/2) + tourné de -turn((world - cam*p) * zoom)
```

Une caméra qui tourne fait tourner ses layers monde dans l'autre sens, autour du centre du viewport,
layers avec parallax compris. Les layers écran et le HUD ne bougent pas. Tout ce qui est dans un layer
monde tourne, un texte aussi : voir [un élément qui ne tourne pas](/fr/api/html-handle#sous-une-camera-qui-tourne).

Comme la div intérieure porte la transformation caméra et que chaque slot d'entité en est
un enfant, `syncWorldPosition` n'a jamais besoin de connaître la caméra.

### Parallax

`px` et `py` sont le facteur `parallax` du layer (`{ x, y }`, `1` si absent).
Un layer `'world'` avec `parallax: { x: 0.5, y: 0.5 }` se déplace de la moitié du déplacement de la caméra ; `0` le laisse immobile.
Les layers `'screen'` ne bougent jamais. Le facteur est lu à chaque frame : `layerManager.setParallax` s'applique au rendu suivant.

### Migration

Un zoom supérieur à 1 agrandit désormais le monde, comme dans `@gwenjs/renderer-core`. Un jeu qui
compensait avec `setZoom(1 / x)` appelle maintenant `setZoom(x)`. Un jeu qui centrait son layer
monde à la main pour le cas sans caméra peut retirer ce code : sans caméra, le monde `(0, 0)` est
au centre du viewport.

## Viewports

Les viewports sont déclarés dans `gwen.config.ts` sous la clé `viewports` — GWEN
les enregistre automatiquement au démarrage, avant l'exécution de tout plugin renderer.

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

::: tip Viewport par défaut
Si vous omettez `viewports`, GWEN crée automatiquement un seul viewport plein écran nommé
`'main'`. Vous ne devez le déclarer explicitement que lorsque vous en voulez plusieurs.
:::

Pour plus d'informations sur les layouts de viewports, l'API dynamique
`useViewportManager()` et comment lier une caméra à un viewport, consultez le
[guide Viewports](https://gwenjs.github.io/docs/rendering/viewports).

## Split-screen

Liez chaque layer à son viewport via `viewportId` dans `HTMLLayerDef` :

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
        overlay:  { order: 200 }, // plein écran — pas de viewportId
      },
    }),
  ],
  viewports: {
    p1: { x: 0,   y: 0, width: 0.5, height: 1 },
    p2: { x: 0.5, y: 0, width: 0.5, height: 1 },
  },
})
```

## Viewport dynamique (minimap)

Ajoutez ou supprimez des viewports à l'exécution via `useViewportManager()`. Le
plugin réagit immédiatement via les hooks `viewport:add` et `viewport:remove` :

```ts
// LayoutSystem.ts
import { useViewportManager } from '@gwenjs/renderer-core'
import { defineSystem } from '@gwenjs/core/system'

export const LayoutSystem = defineSystem('LayoutSystem', () => {
  const viewports = useViewportManager()

  // Activation de la minimap :
  viewports.set('minimap', { x: 0.75, y: 0.75, width: 0.25, height: 0.25 })

  // Désactivation de la minimap :
  viewports.remove('minimap')
})
```

## Split-screen N joueurs avec les templates de layers

Utilisez `layerTemplates` pour créer des layers automatiquement pour chaque viewport
ajouté à l'exécution. Le placeholder `{id}` dans la clé est remplacé par l'identifiant
du viewport :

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
        overlay: { order: 200 },
      },
      layerTemplates: {
        'world_{id}': { order: 10, coordinate: 'world' },
        'hud_{id}':   { order: 100 },
      },
    }),
  ],
  viewports: {
    p1: { x: 0, y: 0, width: 0.5, height: 1 },
  },
})
```

```ts
// PlayerSystem.ts
import { useEngine } from '@gwenjs/core'
import { defineSystem } from '@gwenjs/core/system'
import { useViewportManager } from '@gwenjs/renderer-core'
import { useHTML } from '@gwenjs/renderer-html'

export const PlayerSystem = defineSystem('PlayerSystem', () => {
  const engine = useEngine()
  const viewports = useViewportManager()

  engine.hooks.hook('viewport:add', ({ id }) => {
    // Les layers 'world_p2' et 'hud_p2' sont maintenant disponibles
    const hud = useHTML(`hud_${id}`, 'hud-root')
    hud.mount(`<div class="hud">Joueur ${id}</div>`)
  })

  // Le joueur 2 rejoint — les layers 'world_p2' et 'hud_p2' sont créés instantanément
  viewports.set('p2', { x: 0.5, y: 0, width: 0.5, height: 1 })
})
```

## Limitations

- **Caméras en perspective (3D) :** traitées comme une absence de caméra (caméra virtuelle en
  `(0, 0)`, zoom 1) — CSS ne peut pas représenter une projection en perspective comme une
  transformation CSS 2D.
- **Rotation de caméra autour de x ou y :** non appliquée. Seule la rotation autour de z l'est.
