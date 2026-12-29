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

Le handle est automatiquement démonté lorsque l'acteur est détruit (`onDestroy` est enregistré en interne). Quand une navigation quitte une scène, ses slots d'un layer monde restent dans la page jusqu'à l'image suivante : un changement de niveau ne montre donc pas un monde vide. Ils ne prennent aucun clic pendant ce temps, et le contenu d'un framework est nettoyé au début de cette image. Un `HTMLElement` monté par les deux niveaux n'est qu'à un seul endroit : il va dans le nouveau slot, et manque sur cette image. Quand la navigation dure plusieurs images (`onPreload`, un `onTransitionExit` ou un `onExit` async), ce que dessine la factory de la scène suivante se voit par-dessus l'ancien niveau : dessinez-le dans `onEnter`.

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
