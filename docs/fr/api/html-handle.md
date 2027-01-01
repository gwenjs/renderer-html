# HTMLHandle

Interface retournée par [`useHTML()`](/fr/api/). Contrôle le slot DOM d'une entité dans un layer.

```ts
interface HTMLHandle {
  mount(content: unknown): void
  update(props: Record<string, unknown>): void
  setVisible(visible: boolean): void
  syncWorldPosition(x: number, y: number): void
  follow(entity: EntityId | null): void
  unmount(): void
}
```

---

## mount(content)

Remplace le contenu du slot. Nettoie tout contenu précédent en premier.

| Type de contenu | Comportement                                                            |
|-----------------|-------------------------------------------------------------------------|
| `string`        | Défini comme `innerHTML`                                                |
| `HTMLElement`   | Ajouté en tant que nœud enfant                                          |
| autre           | Passé à `renderFn` si configuré, sinon `String(content)` comme innerHTML |

```ts
hud.mount('<div class="score">42</div>')
hud.mount(document.createElement('canvas'))
hud.mount(<ScoreWidget value={42} />)  // avec adaptateur renderFn
```

---

## update(props)

Reflète les données mises à jour sur le conteneur du slot sans remplacer le contenu.

Pour le contenu **string/HTMLElement**, les props sont écrits en tant qu'attributs `data-prop-*` afin que le CSS et les scripts externes puissent les lire :

```ts
hud.update({ score: 99, combo: 3 })
// → container.setAttribute('data-prop-score', '99')
// → container.setAttribute('data-prop-combo', '3')
```

Pour le contenu **JSX** (lorsque `renderFn` est défini), appelez à nouveau `mount()` avec les props mises à jour — le framework gère la réconciliation.

---

## setVisible(visible)

Affiche ou masque le slot sans le démonter.

```ts
hud.setVisible(false)  // display: none
hud.setVisible(true)   // display: ''
```

---

## syncWorldPosition(x, y)

Positionne le conteneur du slot en coordonnées d'espace monde. Uniquement significatif sur les layers déclarés avec `coordinate: 'world'`.

```ts
hud.syncWorldPosition(entity.x, entity.y)
// → container.style.transform = 'translate(Xpx, Ypx)'
```

Elle n'écrit qu'une place : l'élément est droit, à l'échelle 1, même si le handle suivait avant un acteur tourné.

À utiliser pour ce qui ne bouge pas dans le monde. Pour une entité en mouvement, utilisez `follow` : sous une caméra qui bouge, une position écrite depuis `onUpdate()` est celle du dernier pas, et elle tremble au-dessus de 60 Hz.

---

## follow(entity)

Place, tourne et met à l'échelle le slot comme le transform 2D de `entity` à chaque rendu, entre ses deux derniers pas, comme la caméra du layer. Au plus un pas de retard. `follow(null)` l'arrête. L'entité doit avoir un transform 2D : sans lui, le slot n'est pas placé.

```ts
hud.follow(entityId)
```

La place, la rotation et l'échelle sont toujours celles du même instant, dans le monde : sous un parent, l'élément tourne et change d'échelle avec lui aussi. Une téléportation est une coupure pour les trois.

Sous un parent en miroir, à `scaleTo(-1, 1)`, l'élément est en miroir aussi. Une limite vient de la pose dans le monde que donne le moteur : l'inclinaison d'un enfant tourné sous un parent avec deux échelles différentes n'est pas dessinée.

Un retournement est une coupure, pour l'acteur et pour tout ce qu'il porte : aucune image ne les montre entre les deux côtés, et ils ne glissent pas pendant ce pas. Pour qu'un personnage regarde de l'autre côté avec ce qu'il porte, comme une épée, retournez son acteur : `transform.scaleTo(-1, 1)`. Pour retourner l'image de l'acteur seule, utilisez CSS : `transform: scaleX(-1)` sur votre propre élément. Ne retournez pas un acteur si une entité sous lui a son propre corps 2D : tous les parents d'un corps doivent avoir une échelle uniforme et positive.

Le slot tourne et change d'échelle autour de la place de l'acteur, qui est son coin en haut à gauche. Pour centrer le contenu sur l'acteur, décalez-le en CSS, par exemple `position: absolute; left: -20px; top: -5px` pour une boîte de 40 par 10. Un `syncWorldPosition` sur un handle qui suit une entité est écrasé au rendu suivant.

Le slot est caché dès l'appel de `follow`, jusqu'à la première pose de l'acteur. Un acteur créé en pleine partie n'est jamais dessiné en (0, 0). `setVisible(false)` le garde caché après la première pose. `syncWorldPosition` donne une place tout de suite, et le slot est montré là. Une entité sans noeud de transform 2D ne peut pas avoir de pose : son slot est montré, non placé, dès le premier rendu. Le même masquage vaut quand un handle placé par une pose suit un nouvel acteur qui n'a pas encore de pose. Une place écrite par le jeu reste montrée.

Pendant que la simulation est retenue (un overlay modal, un changement de scène, `holdSimulation`), le slot d'un nouvel acteur est caché jusqu'à sa pose, là aussi. La pose arrive à l'image suivante. Le slot est alors montré à la place de l'acteur jusqu'à la fin de la pause, même si son transform bouge. Pour déplacer le slot pendant la pause, appelez `follow(null)`, puis `syncWorldPosition`.

Mesuré dans Chromium sur un ordinateur de bureau rapide (Apple M4 Max) : 1 000 éléments qui bougent prennent 2,2 ms du thread principal par image, et 3,0 ms s'ils tournent et changent d'échelle aussi. Pour 5 000, c'est 9,9 ms et 13,8 ms, presque toute la durée d'une image à 60 Hz (16,7 ms) : au-delà de quelques milliers d'éléments qui bougent, prenez un rendu canvas ou WebGL. Un acteur immobile ne coûte aucune écriture.

### Un élément qui ne tourne pas

Un nom ou une barre de vie ne doit pas tourner, grandir ou se lire à l'envers quand son acteur tourne, change d'échelle ou est retourné. N'utilisez pas `follow` pour lui : donnez-lui la place de l'acteur dans `onRender`. Là, `transform.world` est la pose dessinée, entre les deux derniers pas : l'étiquette ne tremble pas.

```ts build
import { defineActor, onStart, useEntityId, useTransform } from '@gwenjs/core/actor'
import { onRender } from '@gwenjs/core/system'
import { useHTML } from '@gwenjs/renderer-html'

export const Barrel = defineActor(() => {
  const id = useEntityId()
  const transform = useTransform()
  const picture = useHTML('world', String(id))
  const label = useHTML('world', `${id}:label`)
  onStart(() => {
    picture.mount('<div class="barrel"></div>')
    picture.follow(id)
    label.mount('<div class="label">Baril</div>')
  })
  onRender(() => label.syncWorldPosition(transform.world.x, transform.world.y))
})
```

#### Sous une caméra qui tourne

Cet élément tourne avec la caméra, comme tout ce qui est dans un layer monde. Sa place reste juste. Pour le garder droit à l'écran, tournez ce que vous avez monté de la rotation de la caméra. `readCameraPose` donne celle qui est dessinée : son sixième nombre, en radians.

```ts build
import { useEngine } from '@gwenjs/core'
import { defineActor, onStart, useEntityId, useTransform } from '@gwenjs/core/actor'
import { onRender } from '@gwenjs/core/system'
import { readCameraPose, useCameraManager } from '@gwenjs/renderer-core'
import { useHTML } from '@gwenjs/renderer-html'

export const Sign = defineActor(() => {
  const engine = useEngine()
  const cameras = useCameraManager()
  const transform = useTransform()
  const label = useHTML('world', `${useEntityId()}:label`)
  const text = document.createElement('div')
  text.textContent = 'Sortie'
  onStart(() => label.mount(text))
  onRender(() => {
    label.syncWorldPosition(transform.world.x, transform.world.y)
    const camera = cameras.get('main')
    if (camera) text.style.rotate = `${readCameraPose(engine, camera)[5]}rad`
  })
})
```

Le texte tourne autour de son propre centre. Mettez `transform-origin: 0 0` pour le tourner autour de la place de l'acteur.

---

## Un acteur poolé

Un acteur poolé rendu à son pool n'est pas démonté : son élément reste dessiné où il était. Cachez-le dans `onDisable` et montrez-le de nouveau dans `onEnable`.

```ts build
import {
  defineActor,
  defineActorPool,
  onDisable,
  onEnable,
  onStart,
  useEntityId,
} from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'

export const Bullet = defineActor(() => {
  const id = useEntityId()
  const html = useHTML('world', String(id))
  onStart(() => {
    html.mount('<div class="bullet"></div>')
    html.follow(id)
  })
  onDisable(() => html.setVisible(false))
  onEnable(() => html.setVisible(true))
})

export const BulletPool = defineActorPool(Bullet, { size: 32 })
```

À sa première vie, l'élément attend la pose de l'acteur, comme pour tout `follow`.

---

## unmount()

Supprime le contenu du slot et le libère du layer. Appelé automatiquement par `useHTML()` via `onDestroy` — n'appelez manuellement que si vous avez besoin d'un nettoyage anticipé. Un appel manuel retire le slot tout de suite. Quand une navigation quitte la scène, un slot d'un layer monde [reste jusqu'à l'image suivante](/fr/api/).

```ts
hud.unmount()
```
