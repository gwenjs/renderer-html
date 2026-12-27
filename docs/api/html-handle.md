# HTMLHandle

Interface returned by [`useHTML()`](/api/). Controls one entity's DOM slot inside a layer.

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

Replaces the slot's content. Cleans up any previous content first.

| Content type   | Behaviour                                                     |
|----------------|---------------------------------------------------------------|
| `string`       | Set as `innerHTML`                                            |
| `HTMLElement`  | Appended as a child node                                      |
| anything else  | Passed to `renderFn` if configured, otherwise `String(content)` as innerHTML |

```ts
hud.mount('<div class="score">42</div>')
hud.mount(document.createElement('canvas'))
hud.mount(<ScoreWidget value={42} />)  // with renderFn adapter
```

---

## update(props)

Reflects updated data on the slot container without replacing content.

For **string/HTMLElement** content, props are written as `data-prop-*` attributes so CSS and external scripts can read them:

```ts
hud.update({ score: 99, combo: 3 })
// → container.setAttribute('data-prop-score', '99')
// → container.setAttribute('data-prop-combo', '3')
```

For **JSX** content (when `renderFn` is set), call `mount()` again with updated props — the framework handles reconciliation.

---

## setVisible(visible)

Shows or hides the slot without unmounting it.

```ts
hud.setVisible(false)  // display: none
hud.setVisible(true)   // display: ''
```

---

## syncWorldPosition(x, y)

Positions the slot container in world-space coordinates. Only meaningful on layers declared with `coordinate: 'world'`.

```ts
hud.syncWorldPosition(entity.x, entity.y)
// → container.style.transform = 'translate(Xpx, Ypx)'
```

Use it for what does not move in the world. For a moving entity, use `follow`: under a camera that moves, a position written from `onUpdate()` is the one of the last step, and it shakes above 60 Hz.

---

## follow(entity)

Places the slot at the 2D transform of `entity` on every render, between its last two steps, like the camera of the layer. At most one step late. `follow(null)` stops it. The entity needs a 2D transform: without one, the slot is not placed.

```ts
hud.follow(entityId)
```

Only the translation is applied. Offset the content with CSS. A `syncWorldPosition` on a following handle is overwritten at the next render.

The slot is hidden from the call of `follow` until the actor has its first pose. An actor spawned in the middle of a game is never drawn at (0, 0). `setVisible(false)` keeps it hidden after the first pose. `syncWorldPosition` gives a place at once, and the slot is shown there. An entity with no 2D transform node cannot get a pose: its slot is shown, not placed, from the first render. The same hiding applies when a handle that a pose placed follows a new actor with no pose yet. A place written by the game stays shown.

While the simulation is held (a modal overlay, a scene change, `holdSimulation`), no pose is stored. A slot whose actor has no pose is then shown at the origin of its layer, not hidden for the whole hold. A reused handle is shown at its last place. When the hold ends, the slot is hidden until the pose, then it is shown at the place of its actor. To place it during the hold, call `syncWorldPosition`.

---

## A pooled actor

A pooled actor given back to its pool is not unmounted: its element stays drawn where it was. Hide it in `onDisable` and show it again in `onEnable`.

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

On its first life, the element waits for the pose of the actor, as for any `follow`.

---

## unmount()

Removes the slot content and releases it from the layer. Called automatically by `useHTML()` via `onDestroy` — only call manually if you need early cleanup.

```ts
hud.unmount()
```
