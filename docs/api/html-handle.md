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

It writes a place only: the element is straight, at scale 1, even if the handle followed a turned actor before.

Use it for what does not move in the world. For a moving entity, use `follow`: under a camera that moves, a position written from `onUpdate()` is the one of the last step, and it shakes above 60 Hz.

---

## follow(entity)

Places, turns and scales the slot like the 2D transform of `entity` on every render, between its last two steps, like the camera of the layer. At most one step late. `follow(null)` stops it. The entity needs a 2D transform: without one, the slot is not placed.

```ts
hud.follow(entityId)
```

The place, the rotation and the scale are always those of the same moment, in the world: under a parent, the element turns and scales with it too. A teleport is a cut for all three.

Under a mirrored parent, at `scaleTo(-1, 1)`, the element is mirrored too. One limit comes from the world pose that the engine gives: the skew of a turned child under a parent with two different scales is not drawn.

A flip is a cut, for the actor and for all it carries: no picture shows them between the two sides, and they do not glide during that step. To make a character face the other way with what it carries, like a sword, flip its actor: `transform.scaleTo(-1, 1)`. To flip the picture of the actor alone, use CSS: `transform: scaleX(-1)` on your own element. Do not flip an actor when anything under it has its own 2D body: all the parents of a body need a uniform and positive scale.

The slot turns and scales about the place of the actor, which is its top left corner. To centre the content on the actor, offset it with CSS, for example `position: absolute; left: -20px; top: -5px` for a box of 40 by 10. A `syncWorldPosition` on a following handle is overwritten at the next render.

The slot is hidden from the call of `follow` until the actor has its first pose. An actor spawned in the middle of a game is never drawn at (0, 0). `setVisible(false)` keeps it hidden after the first pose. `syncWorldPosition` gives a place at once, and the slot is shown there. An entity with no 2D transform node cannot get a pose: its slot is shown, not placed, from the first render. The same hiding applies when a handle that a pose placed follows a new actor with no pose yet. A place written by the game stays shown.

While the simulation is held (a modal overlay, a scene change, `holdSimulation`), the slot of a new actor is hidden until its pose too. The pose comes on the next picture. The slot is then shown at the place of the actor until the hold ends, even if its transform moves. To move the slot during the hold, call `follow(null)`, then `syncWorldPosition`.

Measured in Chromium on a fast desktop (Apple M4 Max): 1,000 elements that move take 2.2 ms of the main thread per picture, and 3.0 ms when they turn and scale too. For 5,000 it is 9.9 ms and 13.8 ms, most of the 16.7 ms of a picture at 60 Hz: past a few thousand moving things, use a canvas or WebGL renderer. An actor that does not move costs no write.

### An element that does not turn

A name or a health bar must not turn, grow or be read backwards when its actor turns, scales or is flipped. Do not use `follow` for it: give it the place of the actor in `onRender`. There, `transform.world` is the drawn pose, between the last two steps, so the label does not shake.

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
    label.mount('<div class="label">Barrel</div>')
  })
  onRender(() => label.syncWorldPosition(transform.world.x, transform.world.y))
})
```

#### Under a camera that turns

This element turns with the camera, as all that is in a world layer does. Its place stays right. To keep it straight on the screen, turn what you mounted by the turn of the camera. `readCameraPose` gives the one that is drawn: its sixth number, in radians.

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
  text.textContent = 'Exit'
  onStart(() => label.mount(text))
  onRender(() => {
    label.syncWorldPosition(transform.world.x, transform.world.y)
    const camera = cameras.get('main')
    if (camera) text.style.rotate = `${readCameraPose(engine, camera)[5]}rad`
  })
})
```

The text turns about its own centre. Set `transform-origin: 0 0` to turn it about the place of the actor.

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

Removes the slot content and releases it from the layer. Called automatically by `useHTML()` via `onDestroy` — only call manually if you need early cleanup. A manual call removes the slot at once. When a navigation leaves the scene, a slot of a world layer [stays until the next picture](/api/).

```ts
hud.unmount()
```
