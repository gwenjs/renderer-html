# Layers

Un layer est un conteneur `<div>` nommé géré par `LayerManager`. Une instance de renderer peut déclarer autant de layers que nécessaire.

## Configuration

```ts
import rendererHtml from '@gwenjs/renderer-html/module'

rendererHtml({
  layers: {
    background: { order: 0   },          // ciel, animations CSS parallaxe
    bubbles:    { order: 20, coordinate: 'world' }, // bulles de dialogue en espace monde
    hud:        { order: 100 },          // barre de vie, score, minimap
  },
})
```

| Champ        | Type                      | Défaut     | Description                                              |
|--------------|---------------------------|------------|----------------------------------------------------------|
| `order`      | `number`                  | requis     | z-index. Doit être unique parmi tous les renderers.      |
| `coordinate` | `'screen'` \| `'world'`  | `'screen'` | `'world'` active `syncWorldPosition()` sur les handles.  |
| `parallax`   | `{ x, y }`                | `{ x: 1, y: 1 }` | Layers `'world'` uniquement. Facteur appliqué à la position de la caméra : `0` laisse le layer immobile, `0.5` le déplace de la moitié du déplacement de la caméra, `2` du double. Écrit à l'exécution par `layerManager.setParallax(layer, { x, y })`. |

## Comment les layers sont montés

`LayerManager` trie tous les layers de tous les plugins renderer par `order`, puis les insère en tant qu'enfants du conteneur racine. Chaque `<div>` reçoit :

```html
<div
  data-gwen-layer="renderer:html:hud"
  style="position:absolute; inset:0; z-index:100; pointer-events:none"
></div>
```

`pointer-events: none` est appliqué automatiquement sur les layers en coordonnées `screen` afin que l'overlay DOM ne bloque pas les entrées du jeu. Supprimez-le sur des éléments enfants spécifiques lorsqu'une interface interactive est nécessaire.

## Slots par entité

À l'intérieur de chaque layer, chaque entité qui appelle `useHTML(layerName)` obtient son propre `<div>` enfant :

```html
<div data-gwen-layer="renderer:html:hud">
  <div data-gwen-slot="42" style="position:absolute"><!-- contenu entité 42 --></div>
  <div data-gwen-slot="43" style="position:absolute"><!-- contenu entité 43 --></div>
</div>
```

**Layer monde** — structure à deux divs : une div extérieure qui découpe le viewport et une div intérieure qui porte la transformation caméra. Les slots vivent dans la div intérieure, la transformation caméra s'applique donc automatiquement :

```html
<div data-gwen-layer="renderer:html:bubbles"
     style="position:absolute; overflow:hidden; /* région du viewport */">
  <div style="position:absolute; transform-origin:0 0;
              transform:translate(vpW/2 - camX*zoom, vpH/2 - camY*zoom) scale(zoom)">
    <div data-gwen-slot="42" style="position:absolute"><!-- contenu entité 42 --></div>
    <div data-gwen-slot="43" style="position:absolute"><!-- contenu entité 43 --></div>
  </div>
</div>
```

`zoom` est en pixels par unité monde : zoom 2 agrandit le monde ×2. Sans caméra, le monde `(0, 0)` est au centre du viewport.

Les slots sont alloués au premier appel de `useHTML()` et libérés automatiquement lors de la destruction de l'acteur.
