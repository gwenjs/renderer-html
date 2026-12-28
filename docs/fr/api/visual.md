# useBox()

Dessine une boîte d'une couleur à la pose d'un acteur. Vous n'écrivez pas de HTML et ne déclarez pas de layer.

```ts build
import { defineActor, useTransform } from '@gwenjs/core/actor'
import { onUpdate } from '@gwenjs/core/system'
import { useBox } from '@gwenjs/renderer-html/visual'

export const Hero = defineActor(() => {
  const transform = useTransform()
  const body = useBox({ w: 20, h: 40, color: '#c81e5a', anchor: [0.5, 1] })
  onUpdate((dt) => {
    transform.translate(60 * dt, 0)
    body.set({ order: transform.world.y }) // plus bas à l'écran, c'est devant
  })
})
```

Appelez-la dans la factory d'un acteur. Un acteur peut avoir plusieurs boîtes. `set` ne change que les champs donnés.

| Champ     | Défaut       | Sens |
|-----------|--------------|------|
| `w`, `h`  | requis       | Taille en unités du monde. Au zoom 1 de la caméra, une unité est un pixel CSS. |
| `color`   | requis       | `#rgb` ou `#rrggbb`. |
| `round`   | `false`      | Dessine une ellipse dans la boîte. |
| `anchor`  | `[0.5, 0.5]` | Le point de la boîte posé sur l'acteur, de 0 à 1. |
| `order`   | `0`          | Le plus haut est devant. 0.5 est entre 0 et 1. À ordre égal, la dernière boîte créée est devant. |
| `opacity` | `1`          | De 0 à 1. |
| `visible` | `true`       | `false` cache la boîte. |

## Règles

- La boîte bouge, tourne et change d'échelle avec la pose dessinée de son acteur. Un acteur sans transform est en `(0, 0)` : le centre de l'écran quand il n'y a pas de caméra.
- Rien n'est dessiné tant que l'acteur attend dans son pool ou que sa scène dort. Sous une scène modale, la boîte reste dessinée. Elle disparaît avec son acteur.

## Dans un kit

Un paquet qui dessine importe `useBox` depuis `#gwen/visual` et ne nomme aucun renderer. Le build le relie à celui-ci dès que le jeu liste son module : il n'y a rien à régler. Quand un autre module listé implémente aussi `#gwen/visual`, le jeu doit choisir. Sans ce choix, sa config est refusée, même si rien n'importe l'entrée :

```ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'
import otherRenderer from '@my-scope/other-renderer/module'

export default defineConfig({
  modules: [rendererHtml(), otherRenderer()],
  contracts: { visual: '@gwenjs/renderer-html' },
})
```

`useImage` et `preloadImage` ne sont pas encore dans ce renderer : un jeu ne se construit pas quand un de ses fichiers, ou de ses paquets, les importe.

## Le layer

Le renderer crée un layer monde, `gwen:visual`, à la première boîte. Son ordre est 1, et il est sous les layers d'ordre 1 que vous déclarez. Un layer d'ordre 0 ou moins est derrière les boîtes, comme la scène d'un renderer canvas à l'ordre 0, sa valeur par défaut. Les boîtes ne reçoivent aucun clic.

Avec plusieurs viewports, les boîtes sont dans un seul : le `viewportId` des [options](/fr/api/options), sinon le premier.

## Coût

Un jeu qui n'importe pas cette entrée paie moins de 100 octets, et aucun temps. Une boîte immobile ne coûte aucune écriture. Mesuré dans Chromium sur un ordinateur de bureau rapide (Apple M4 Max), thread principal par image : 1 000 boîtes qui bougent prennent 2,7 ms, et 5 000 prennent 12,9 ms, presque toute la durée d'une image à 60 Hz (16,7 ms). Triées par `y`, quand elles se dépassent sans cesse : 6,0 ms pour 1 000, mais 116 ms pour 5 000. Les éléments sont triés une fois par image, et seule une boîte qui en dépasse une autre est déplacée dans la page.
