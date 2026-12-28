# World-Space Bubbles

Speech bubbles that follow entities in world coordinates.

## Setup

```ts
// gwen.config.ts
import rendererHtml from '@gwenjs/renderer-html/module'

rendererHtml({
  layers: {
    background: { order: 0 },
    bubbles:    { order: 20, coordinate: 'world' },
    hud:        { order: 100 },
  },
})
```

## Actor

`follow` places the bubble at the 2D transform of the entity, so `NPCPrefab` needs one. The bubble turns and scales with the entity too: for one that turns, scales or is flipped, see [an element that does not turn](/api/html-handle#an-element-that-does-not-turn).

```ts
import { defineActor, useEntityId } from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'
import { Dialogue } from './components'

export const NPCActor = defineActor(NPCPrefab, () => {
  const entityId = useEntityId()
  const bubble = useHTML('bubbles', String(entityId))

  onStart(() => {
    bubble.mount(`<div class="bubble">${Dialogue.line[entityId]}</div>`)
    bubble.follow(entityId)
  })

  onUpdate(() => bubble.setVisible(Dialogue.active[entityId]))
})
```

## CSS

```css
.bubble {
  position: absolute;
  top: -60px; /* 60 world units above the entity */
  background: white;
  border: 2px solid #333;
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 14px;
  white-space: nowrap;
  transform: translateX(-50%); /* centre horizontally on the anchor point */
  pointer-events: none;
}

.bubble::after {
  content: '';
  position: absolute;
  bottom: -10px;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: #333;
}
```
