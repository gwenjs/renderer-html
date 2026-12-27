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

À utiliser pour ce qui ne bouge pas dans le monde. Pour une entité en mouvement, utilisez `follow` : sous une caméra qui bouge, une position écrite depuis `onUpdate()` est celle du dernier pas, et elle tremble au-dessus de 60 Hz.

---

## follow(entity)

Place le slot au transform 2D de `entity` à chaque rendu, entre ses deux derniers pas, comme la caméra du layer. Au plus un pas de retard. `follow(null)` l'arrête. L'entité doit avoir un transform 2D : sans lui, le slot n'est pas placé.

```ts
hud.follow(entityId)
```

Seule la translation est appliquée. Décalez le contenu en CSS. Un `syncWorldPosition` sur un handle qui suit une entité est écrasé au rendu suivant.

Le slot est caché dès l'appel de `follow`, jusqu'à la première pose de l'acteur. Un acteur créé en pleine partie n'est jamais dessiné en (0, 0). `setVisible(false)` le garde caché après la première pose. `syncWorldPosition` donne une place tout de suite, et le slot est montré là. Une entité sans noeud de transform 2D ne peut pas avoir de pose : son slot est montré, non placé, dès le premier rendu. Le même masquage vaut quand un handle placé par une pose suit un nouvel acteur qui n'a pas encore de pose. Une place écrite par le jeu reste montrée.

Pendant que la simulation est retenue (un overlay modal, un changement de scène, `holdSimulation`), aucune pose n'est enregistrée. Un slot dont l'acteur n'a pas de pose est alors montré à l'origine de son layer, il n'est pas caché pendant toute la pause. Un handle réutilisé est montré à sa dernière place. À la fin de la pause, le slot est caché jusqu'à la pose, puis il est montré à la place de son acteur. Pour le placer pendant la pause, appelez `syncWorldPosition`.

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

Supprime le contenu du slot et le libère du layer. Appelé automatiquement par `useHTML()` via `onDestroy` — n'appelez manuellement que si vous avez besoin d'un nettoyage anticipé.

```ts
hud.unmount()
```
