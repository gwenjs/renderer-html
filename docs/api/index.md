# useHTML()

Composable that allocates a DOM slot for one entity in a named HTML layer.

```ts
function useHTML(layerName?: string, slotKey?: string): HTMLHandle
```

**Must be called inside `defineActor()`.**

| Parameter   | Type     | Default               | Description                                                  |
|-------------|----------|-----------------------|--------------------------------------------------------------|
| `layerName` | `string` | first declared layer  | Layer name as declared in `gwen.config.ts`.                  |
| `slotKey`   | `string` | `''`                  | Name of the slot, unique within its [owner](#who-owns-a-key). Use a fixed string for singleton actors (`'hud'`, `'score'`), or `String(entityId)` when multiple instances of the same actor can coexist (NPCs, enemies…). `entityId` is the ECS entity ID available in the `defineActor` factory scope. |

**Throws**
- `GwenPluginNotFoundError` — if `@gwenjs/renderer-html` is not installed.
- `UnknownLayerError` — if `layerName` was not declared in the renderer config.

**Returns** an [`HTMLHandle`](/api/html-handle).

The handle is automatically unmounted when the actor is destroyed (`onDestroy` is registered internally).

## Who owns a key

A slot belongs to the scene, the actor, the system, the plugin or the zone (`useZones`) that calls `useHTML`. Two owners can use the same layer and the same key: each one has its own slot.

- Two levels can both call `useHTML('world', 'hero')`. The one that ends removes its own content only.
- A scene and an overlay, or two actors, that use the same key at the same time are both drawn. The slot made last is in front. One owner cannot write in the slot of another one: share the handle, or an event.
- One owner that asks twice for the same key gets the same slot: the last `mount` replaces the content. A pooled actor that is taken again, and a `keepAlive` scene that wakes, keep their slot.
- `onEnter` is part of its scene, and a state of `useStates` is part of its actor: with the same key, they write in the same slot. The slot goes when the state ends, also with the content the actor put there before. For a content that outlives the state, use another key.
- A call with no owner, in `engine.run`, shares the slot of its key with the other calls with no owner. The first one that ends removes it.

In the page, `data-gwen-slot` is the key, so `[data-gwen-slot="hero"]` can match two elements. Put a class in your content to style it or to find it.

## Example

```ts
import { defineActor, useEntityId } from '@gwenjs/core/actor'

export const BossActor = defineActor(BossPrefab, () => {
  const entityId = useEntityId()
  const nameplate = useHTML('bubbles', String(entityId))

  onStart(() => nameplate.mount('<div class="nameplate">Boss</div>'))
  onDestroy(() => { /* handle.unmount() already registered — nothing to do */ })
})
```
