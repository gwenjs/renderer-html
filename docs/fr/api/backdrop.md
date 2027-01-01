# useTiles() et useScenery()

`useTiles` dessine une carte de tuiles, et `useScenery` une image qui bouge avec la caméra, comme un ciel ou une ligne de collines. Vous n'écrivez pas de HTML et ne déclarez pas de layer.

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

Appelez-les dans la factory d'une scène, d'un acteur ou d'un système. Les champs, la parallaxe, les collisions d'une carte et l'effet d'une carte fausse sont les mêmes pour tous les renderers : voir [`#gwen/backdrop`](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/fr/api/backdrop.md) dans GWEN. Cette page dit ce qui est propre à ce renderer.

## L'ordre à l'écran

Du fond vers l'avant :

1. Vos layers d'ordre 0 ou moins.
2. Les cartes et les décors, selon leur `order`.
3. Les boîtes et les images de [`useBox` et `useImage`](/fr/api/visual).
4. Les cartes et les décors avec `front: true`, selon leur `order`.
5. Vos layers d'ordre 1 ou plus.

Ils ne prennent aucun clic : il va à ce qui est dessous.

## Les viewports

Avec plusieurs viewports, chacun montre les cartes et les décors avec sa propre caméra. Avec un `viewportId` dans les [options](/fr/api/options#viewportid), ils sont dans ce viewport seulement. C'est la règle des [boîtes et des images](/fr/api/visual#le-layer).

## Quand le navigateur vide ses canvas

Après un redémarrage du processus graphique du navigateur, les cartes et les décors sont redessinés. Ce n'est pas prouvé dans Firefox, ni pour un redémarrage pendant que la page est cachée.

## Ce que cela coûte

Les cartes et les décors placés derrière se partagent un canvas de la taille du viewport, en pixels de l'écran. Ceux de devant s'en partagent un autre. Un côté vide n'a pas de canvas. Ils sont redessinés seulement quand une caméra, une taille ou l'un d'eux change.

Pour une carte de 100 sur 40 tuiles en 1280 sur 720, avec une caméra qui bouge, une image demande environ 0,3 ms de travail en plus dans la page (Chromium, Apple M4 Max). Sans carte graphique, le processeur remplit le canvas : 0,5 ms à densité 1, 7 ms à densité 2.

## Dans un kit

Un paquet les importe depuis `#gwen/backdrop` et ne nomme aucun renderer, comme [`useBox`](/fr/api/visual#dans-un-kit). Quand deux modules listés implémentent `#gwen/backdrop`, le jeu doit choisir, avec `contracts: { backdrop: '@gwenjs/renderer-html' }`.
