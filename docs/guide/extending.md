# Extending renderer-html

A game plugin can add behaviour on top of `@gwenjs/renderer-html` without touching its internals. The renderer declares its extension points in one entry, `@gwenjs/renderer-html/extension`. An extension names the renderer and the version of that entry it was built for. The engine refuses to install it when the renderer is absent or too old.

## What the renderer offers

| Extension point | What it is |
|---|---|
| `renderer-html:extension` | The service an extension reads in `setup`: `layer(name)`, `layerNames()`, `allocateHandle(layer, slot)`, `contentAdapters`. |
| `renderer-html:frame` | Hook fired once per render, after the flush and the camera transforms. Payload: `HtmlFrame` (`frameCount`). |
| `renderer-html:layer-added`, `renderer-html:layer-removed` | Hooks fired when a template layer appears or goes away. The first one also fires for the layers of [`useBox()`](/api/visual) and [`useHudText()`](/api/hud). |
| `contentAdapters` | A registry of `HtmlContentAdapter`: renders content that is neither a string nor an element (a JSX tree, for example). |

The version of the entry is `RENDERER_HTML_EXTENSION_API`: `{ major: 1, minor: 0 }`. An extension writes it as literals, so that the number it was built for is baked into its own build.

## An extension that pulses a layer

`gwen-html-fx` adds a class to one layer and updates a CSS variable on every frame. The CSS of the game decides what the pulse looks like.

<<< @/../examples/fx-extension/src/index.ts

- `requires.plugins` names the renderer with the API it needs. Installing the extension before the renderer rejects `CORE:PLUGIN_DEPENDENCY_MISSING`; installing it on a renderer that does not offer the API it was built for (a newer minor, another major) rejects `CORE:PLUGIN_EXTENSION_API_MISMATCH`. In both cases `setup` never runs.
- `setup` reads the service with `engine.inject("renderer-html:extension")`: the requirement guarantees it is there.
- The hook listener is registered in `setup`, so the engine removes it when the extension is removed. `teardown` undoes the DOM changes.
- The file imports only `@gwenjs/renderer-html/extension`, never the root of the renderer, an `internal` path or a deep path.

## The manifest

An extension is a package of its own. It declares the renderer as a peer dependency and lists it in `gwen.extends`.

<<< @/../examples/fx-extension/package.json{json}

The peer range `^1.0.0` cannot be installed while `@gwenjs/renderer-html` is at `0.3.0`. The range follows the release of the renderer you build against.

## Order and removal

Install the renderer first. The engine removes an extension before its renderer: `engine.unuse("@gwenjs/renderer-html")` rejects `CORE:PLUGIN_IN_USE` while `gwen-html-fx` is installed. Removing the extension leaves the renderer running.

The example is compiled against the built package and run on a real engine by `tests/docs/fx-extension.test.ts`.
