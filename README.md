# @gwenjs/renderer-html

[![npm version](https://img.shields.io/npm/v/@gwenjs/renderer-html)](https://www.npmjs.com/package/@gwenjs/renderer-html)
[![CI](https://github.com/gwenjs/renderer-html/actions/workflows/ci.yml/badge.svg)](https://github.com/gwenjs/renderer-html/actions/workflows/ci.yml)
[![License: MPL-2.0](https://img.shields.io/badge/License-MPL--2.0-yellow.svg)](LICENSE)

HTML/CSS renderer plugin for the [Gwen](https://github.com/gwenjs/gwen) game engine.

Mount DOM elements, JSX components, and HTML templates directly into named game layers — HUDs, speech bubbles, world-space health bars, and more.

## Features

- **Named layers** — declare background, game, and HUD layers at different z-indices
- **String · HTMLElement · JSX** — pass raw HTML strings, existing DOM nodes, or JSX elements from any framework via a `FrameworkRenderFn` adapter
- **World-space projection** — attach UI to a moving entity with `follow()`, or to a fixed world position with `syncWorldPosition()`, for speech bubbles, floating labels, and similar effects
- **Auto-cleanup** — `useHTML()` registers `onCleanup()` automatically; works in actors, systems, and scenes

## Documentation

**[gwenjs.github.io/renderer-html](https://gwenjs.github.io/renderer-html)**

## Installation

```bash
pnpm add @gwenjs/renderer-html
```

Peer dependencies: `@gwenjs/core`, `@gwenjs/kit`, `@gwenjs/renderer-core` and `@gwenjs/schema`.
The plugin registers on the render host (`gwen:viewports`) and needs no camera package.

## Quick start

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'

export default defineConfig({
  modules: [
    rendererHtml({
      layers: {
        background: { order: 0 },
        labels:     { order: 10, coordinate: 'world' },
        hud:        { order: 100 },
      },
    }),
  ],
})
```

```ts
import { defineActor, useEntityId } from '@gwenjs/core/actor'
import { useHTML } from '@gwenjs/renderer-html'

export const EnemyActor = defineActor(EnemyPrefab, () => {
  const entityId = useEntityId()
  const label = useHTML('labels', String(entityId))

  onStart(() => {
    label.mount(`<div class="label">Enemy</div>`)
    label.follow(entityId) // the entity needs a 2D transform
  })
})
```

The label turns and scales with the enemy. For one that stays straight, see [An element that does not turn](https://gwenjs.github.io/renderer-html/api/html-handle#an-element-that-does-not-turn).

## API

- `HTMLRendererPlugin`, `HTMLRendererPluginOptions` — the plugin (it renders in the `engine:render` hook)
- `RendererHtmlModuleOptions` — the options of `rendererHtml({ ... })` (the default export of `@gwenjs/renderer-html/module`) in `gwen.config.ts`; exported by `./module` too, for a kit that brings this module
- `HTMLRenderer`, `HTMLRendererOptions`, `HTMLRendererService` — the service behind `renderer:html`
- `HTMLLayerDef`, `HTMLLayerTemplate` — layer declarations
- `useHTML()` — a handle on a named layer, from an actor, a system or a scene
- `useBox()` and `useImage()` from `@gwenjs/renderer-html/visual` — a box of one colour or a picture at the pose of an actor, with no HTML and no layer to declare, and `preloadImage()`: [useBox() and useImage()](https://gwenjs.github.io/renderer-html/api/visual). The entry exports its types too: `AssetRef`, `BoxLook`, `ImageLook`, `HexColor`, `VisualHandle`, `VisualStyle`
- `useHudText()` from `@gwenjs/renderer-html/hud` — a text in a corner of the screen: [useHudText()](https://gwenjs.github.io/renderer-html/api/hud). The entry exports its type too: `HudEntry`
- `useTiles()` and `useScenery()` from `@gwenjs/renderer-html/backdrop` — a map of tiles, and scenery with parallax: [useTiles() and useScenery()](https://gwenjs.github.io/renderer-html/api/backdrop). The entry exports its types too: `BackdropHandle`, `BackdropStyle`, `SceneryLook`, `TileGrid`, `TilesHandle`, `TilesLook`
- `HTMLRendererHandle` — the handle type: an `HTMLHandle` plus `follow(entity)`, which places, turns and scales the handle at the interpolated pose of an entity read through `transform:2d`

## Extending

The `./extension` entry (`@gwenjs/renderer-html/extension`) is the only entry an extension plugin imports. The plugin declares `extensionApi` 1.0 (`RENDERER_HTML_EXTENSION_API`), is named `RENDERER_HTML_PLUGIN_NAME` (`@gwenjs/renderer-html`) and provides the service `renderer-html:extension` (`RendererHtmlExtensionService`):

- `layer(name)` and `layerNames()` read the layers as `HtmlLayerView` (name, coordinate, viewport, element); `allocateHandle(layer, slot)` mounts into one.
- `contentAdapters` is a registry of `HtmlContentAdapter`: the first adapter that accepts content that is neither a string nor an element renders it, before `renderFn`. An adapter that throws is reported on `engine.errors` as `RENDERER_HTML:CONTENT_ADAPTER_FAILED` and removed.
- `RendererHtmlHooks` declares `renderer-html:frame` (an `HtmlFrame`, once per render after the flush and the camera transforms), `renderer-html:layer-added` (an `HtmlLayerView`) and `renderer-html:layer-removed` (a name), the last two for template layers; the first one also for the layers of `./visual` and `./hud`, at their first box and text. The hooks are emitted without `await` (as `@gwenjs/input` does): a listener registered by game code (outside a plugin) that throws, synchronously or asynchronously, gives an unhandled rejection and the listeners registered after it are skipped for that event, whereas a listener registered in a plugin `setup` is reported on `engine.errors` with the plugin as its target.

The guide [Extending renderer-html](https://gwenjs.github.io/renderer-html/guide/extending) walks through a complete extension, `examples/fx-extension`, compiled and run by the test suite.

An extension names the base with literals: `requires: { plugins: [{ name: "@gwenjs/renderer-html", extensionApi: { major: 1, minor: 0 } }] }`.

## License

MPL-2.0
