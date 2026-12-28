# Bulles en espace monde

Bulles de dialogue qui suivent des entités en coordonnées monde.

## Configuration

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

## Acteur

`follow` place la bulle au transform 2D de l'entité : `NPCPrefab` doit en avoir un. La bulle tourne et change d'échelle avec l'entité aussi : pour une entité qui tourne, change d'échelle ou est retournée, voir [un élément qui ne tourne pas](/fr/api/html-handle#un-element-qui-ne-tourne-pas).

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
  top: -60px; /* 60 unités monde au-dessus de l'entité */
  background: white;
  border: 2px solid #333;
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 14px;
  white-space: nowrap;
  transform: translateX(-50%); /* centrer horizontalement sur le point d'ancrage */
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
