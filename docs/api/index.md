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

The handle is automatically unmounted when the actor is destroyed (`onDestroy` is registered internally). When a navigation leaves a scene, its slots of a world layer stay in the page until the next picture, so that a change of level does not show an empty world. They take no click meanwhile, and the content of a framework is cleaned at the start of that picture. An `HTMLElement` that both levels mount is in one place only: it goes to the new slot, and misses that picture.

A navigation can last several pictures: `onPreload`, an async `onTransitionExit` or `onExit`. The old level then stays alone, and what the factory of the next scene draws in a world layer is hidden until the old scene is left. The two change on one picture. A navigation that is refused or fails leaves the old level as it is. To know:

- An overlay takes the place of nothing: it shows at once, during its own `onPreload` too.
- The layers of the screen do not wait: what the factory draws there shows at once.
- A scene that replaces itself is left before its `onPreload`. Draw it in its factory, or the world is empty while it loads.
- Set the camera in `onEnter`: in the factory, it would move the old level.
- Two things still show over the old level: an actor spawned in `onPreload`, which belongs to no scene, and the next factory in a game with no `onPreload` while a slow `scene:transition:leave` listener, registered before this plugin, runs. Spawn in `onEnter`, and fade in `onTransitionExit`.
- If the next scene fails in its `onEnter` after some pictures, the old scene enters again. When its own `onEnter` is async, the world can be empty for one picture; with `keepAlive`, it is not.

When `push` leaves a `keepAlive` scene, its slots of a world layer are hidden with the picture that shows the next scene, and shown again with the picture that takes that scene away. They are not removed, and their content is not cleaned: only the slots that its `onEnter` asked for are. Call `useActor` in the factory: an actor spawned through a `useActor` called in `onEnter` ends with the `push`, one picture before the level.

## Who owns a key

A slot belongs to what calls `useHTML`. Two owners can use the same layer and the same key: each one has its own slot.

| `useHTML` is called in | The slot belongs to |
|---|---|
| a scene factory, or its `onEnter` | the scene |
| an overlay factory, or its `onEnter` | the overlay, not the scene below it |
| the `setup` of a zone (`useZones`) | the zone, not its scene |
| an actor factory, or a state of `useStates` | the actor |
| a system | the system, not the scene that uses it |
| the `setup` of a plugin | the plugin |
| `engine.run`, outside all of these | no owner: every such call shares the slot of its key, and the first one that ends removes it |

- Two levels can both call `useHTML('world', 'hero')`. The one that ends removes its own content only.
- A scene and an overlay, or two actors, that use the same key at the same time are both drawn. The slot made last is in front. One owner cannot write in the slot of another one: share the handle, or an event.
- One owner that asks twice for the same key gets the same slot: the last `mount` replaces the content. A pooled actor that is taken again, and a `keepAlive` scene that wakes, keep their slot.
- The slot goes when a state ends, also with the content the actor put there before under the same key. The same when a `keepAlive` scene goes to sleep and its `onEnter` used the key: mount again in each `onEnter`. For a content that outlives the state or the `onEnter`, use another key.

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
