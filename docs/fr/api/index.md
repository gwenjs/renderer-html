# useHTML()

Composable qui alloue un slot DOM pour une entité dans un layer HTML nommé.

```ts
function useHTML(layerName?: string, slotKey?: string): HTMLHandle
```

**Doit être appelé à l'intérieur de `defineActor()`.**

| Paramètre   | Type     | Défaut                | Description                                                          |
|-------------|----------|-----------------------|----------------------------------------------------------------------|
| `layerName` | `string` | premier layer déclaré | Nom du layer tel que déclaré dans `gwen.config.ts`.                  |
| `slotKey`   | `string` | `''`                  | Nom du slot, unique chez son [propriétaire](#a-qui-appartient-une-cle). Utilisez une chaîne fixe pour les acteurs singleton (`'hud'`, `'score'`), ou `String(entityId)` quand plusieurs instances du même acteur peuvent coexister (NPC, ennemis…). `entityId` est l'identifiant ECS disponible dans la factory de `defineActor`. |

**Exceptions levées**
- `GwenPluginNotFoundError` — si `@gwenjs/renderer-html` n'est pas installé.
- `UnknownLayerError` — si `layerName` n'a pas été déclaré dans la config du renderer.

**Retourne** un [`HTMLHandle`](/fr/api/html-handle).

Le handle est automatiquement démonté lorsque l'acteur est détruit (`onDestroy` est enregistré en interne). Quand une navigation quitte une scène, ses slots d'un layer monde restent dans la page jusqu'à l'image suivante : un changement de niveau ne montre donc pas un monde vide. Ils ne prennent aucun clic pendant ce temps, et le contenu d'un framework est nettoyé au début de cette image. Un `HTMLElement` monté par les deux niveaux n'est qu'à un seul endroit : il va dans le nouveau slot, et manque sur cette image.

Une navigation peut durer plusieurs images : `onPreload`, un `onTransitionExit` ou un `onExit` async. L'ancien niveau reste alors seul, et ce que dessine la factory de la scène suivante dans un layer monde est caché jusqu'au départ de l'ancienne scène. Les deux changent sur une seule image. Une navigation refusée ou qui échoue laisse l'ancien niveau comme il est. À savoir :

- Un overlay ne remplace rien : il se montre tout de suite, pendant son propre `onPreload` aussi.
- Les layers de l'écran n'attendent pas : ce que la factory y dessine se voit tout de suite.
- Une scène qui se remplace elle-même est quittée avant son `onPreload`. Dessinez-la dans sa factory, sinon le monde est vide pendant le chargement.
- Réglez la caméra dans `onEnter` : dans la factory, elle déplacerait l'ancien niveau.
- Deux choses se voient encore par-dessus l'ancien niveau : un acteur créé dans `onPreload`, qui n'appartient à aucune scène, et la factory suivante dans un jeu sans `onPreload`, pendant un listener lent de `scene:transition:leave` enregistré avant ce plugin. Créez l'acteur dans `onEnter`, et faites le fondu dans `onTransitionExit`.
- Si la scène suivante échoue dans son `onEnter` après quelques images, l'ancienne scène entre de nouveau. Quand son propre `onEnter` est async, le monde peut être vide pendant une image ; avec `keepAlive`, il ne l'est pas.

Quand `push` quitte une scène `keepAlive`, ses slots d'un layer monde sont cachés avec l'image qui montre la scène suivante, et montrés de nouveau avec l'image qui enlève cette scène. Ils ne sont pas retirés, et leur contenu n'est pas nettoyé : seuls le sont les slots demandés par son `onEnter`. Appelez `useActor` dans la factory : un acteur créé par un `useActor` appelé dans `onEnter` se termine avec le `push`, une image avant le niveau.

## À qui appartient une clé {#a-qui-appartient-une-cle}

Un slot appartient à ce qui appelle `useHTML`. Deux propriétaires peuvent utiliser le même layer et la même clé : chacun a son slot.

| `useHTML` est appelé dans | Le slot appartient à |
|---|---|
| la factory d'une scène, ou son `onEnter` | la scène |
| la factory d'un overlay, ou son `onEnter` | l'overlay, pas la scène en dessous |
| le `setup` d'une zone (`useZones`) | la zone, pas sa scène |
| la factory d'un acteur, ou un état de `useStates` | l'acteur |
| un système | le système, pas la scène qui l'utilise |
| le `setup` d'un plugin | le plugin |
| `engine.run`, hors de tout cela | aucun propriétaire : tous ces appels partagent le slot de leur clé, et le premier qui se termine le retire |

- Deux niveaux peuvent appeler tous les deux `useHTML('world', 'hero')`. Celui qui se termine retire son contenu, et rien d'autre.
- Une scène et un overlay, ou deux acteurs, qui utilisent la même clé en même temps sont dessinés tous les deux. Le slot créé en dernier est devant. Un propriétaire ne peut pas écrire dans le slot d'un autre : partagez le handle, ou un événement.
- Un propriétaire qui demande deux fois la même clé reçoit le même slot : le dernier `mount` remplace le contenu. Un acteur de pool repris, et une scène `keepAlive` qui se réveille, gardent leur slot.
- Le slot part quand un état se termine, avec aussi le contenu que l'acteur y avait mis avant sous la même clé. De même quand une scène `keepAlive` s'endort et que son `onEnter` a utilisé la clé : refaites le `mount` à chaque `onEnter`. Pour un contenu qui survit à l'état ou au `onEnter`, prenez une autre clé.

Dans la page, `data-gwen-slot` est la clé : `[data-gwen-slot="hero"]` peut donc trouver deux éléments. Mettez une classe dans votre contenu pour lui donner un style ou pour le retrouver.

## Exemple

```ts
import { defineActor, useEntityId } from '@gwenjs/core/actor'

export const BossActor = defineActor(BossPrefab, () => {
  const entityId = useEntityId()
  const nameplate = useHTML('bubbles', String(entityId))

  onStart(() => nameplate.mount('<div class="nameplate">Boss</div>'))
  onDestroy(() => { /* handle.unmount() déjà enregistré — rien à faire */ })
})
```
