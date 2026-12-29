# JSX Adapters

By default, `handle.mount()` accepts strings and `HTMLElement` instances. To mount JSX or VDOM nodes from a framework (React, Preact, Solid…), plug an adapter:

- with the module (`gwen.config.ts`): a content adapter, registered by a small plugin in `src/plugins/`;
- without the module (`engine.use(HTMLRendererPlugin(...))`): the `renderFn` option of the plugin.

A function is not a module option: `rendererHtml({ ... })` only takes `layers`, `layerTemplates`, `viewportId` and `freezeCoveredUi`.

::: tip Vite plugin required
The adapter handles runtime mounting only. To use JSX syntax in actor code, the framework's Vite plugin must also be registered so `.tsx` files are transformed at build time.

Add it via the `vite` field in `gwen.config.ts`:

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'
import react from '@vitejs/plugin-react'

export default defineConfig({
  modules: [
    rendererHtml({
      layers: { hud: { order: 100 } },
    }),
  ],
  vite: {
    plugins: [react()],
  },
})
```

Available plugins: `@vitejs/plugin-react`, `@preact/preset-vite`, `vite-plugin-solid`, etc.
:::

## With the module: a content adapter

A content adapter says which content it renders (`accepts`) and renders it (`mount`). `mount` returns the cleanup, called on `handle.unmount()` and before the next `mount()`. The renderer exposes the adapter registry on the `renderer-html:extension` service (see [Extending renderer-html](./extending)).

Every file of `src/plugins/` is installed after the module plugins. Its default export is a plugin factory called with no arguments:

```ts
// src/plugins/react-html.ts
import { isValidElement } from 'react'
import { createRoot } from 'react-dom/client'
import { definePlugin } from '@gwenjs/kit/plugin'
import type { HtmlContentAdapter } from '@gwenjs/renderer-html/extension'

const reactAdapter: HtmlContentAdapter = {
  accepts: (content) => isValidElement(content),
  mount(content, container) {
    const root = createRoot(container)
    root.render(isValidElement(content) ? content : null)
    return () => root.unmount()
  },
}

export default definePlugin({ provides: [] }, () => {
  let dispose: (() => void) | undefined
  return {
    name: 'react-html-adapter',
    requires: {
      plugins: [{ name: '@gwenjs/renderer-html', extensionApi: { major: 1, minor: 0 } }],
    },
    setup(engine) {
      const html = engine.inject('renderer-html:extension')
      dispose = html.contentAdapters.register('react-html-adapter', reactAdapter)
    },
    teardown() {
      dispose?.()
      dispose = undefined
    },
  }
})
```

Adapters are tried in registration order; the first one that accepts the content wins. An adapter that throws is reported on `engine.errors` as `RENDERER_HTML:CONTENT_ADAPTER_FAILED` and removed. When a navigation leaves a scene, the cleanup of a content in a world layer runs at the start of the next picture; one that throws there is reported as `RENDERER_HTML:CONTENT_CLEANUP_FAILED`.

## Without the module: renderFn

### What is FrameworkRenderFn

```ts
type FrameworkRenderFn = (content: unknown, container: HTMLElement) => () => void
//                                                                      └── cleanup fn
```

The adapter receives the framework element and the slot container. It must return a cleanup function called on `handle.unmount()`.

### React example

```ts
import { createRoot } from 'react-dom/client'
import { HTMLRendererPlugin } from '@gwenjs/renderer-html'
import type { FrameworkRenderFn } from '@gwenjs/renderer-html'

const reactAdapter: FrameworkRenderFn = (content, container) => {
  const root = createRoot(container)
  root.render(content as React.ReactNode)
  return () => root.unmount()
}

await engine.use(HTMLRendererPlugin({
  layers: { hud: { order: 100 } },
  renderFn: reactAdapter,
}))
```

Then in actor code:

```tsx
import { useHTML } from '@gwenjs/renderer-html'

const hud = useHTML('hud', String(entityId))

onStart(() => {
  hud.mount(<HealthBar max={100} />)
})

onUpdate(() => {
  hud.mount(<HealthBar current={Health.current[entityId]} max={100} />)
})
```

### Preact example

```ts
import { render, h } from 'preact'
import type { FrameworkRenderFn } from '@gwenjs/renderer-html'

const preactAdapter: FrameworkRenderFn = (content, container) => {
  render(content as preact.VNode, container)
  return () => render(null, container)
}
```

## Content without an adapter

When no adapter accepts the content and no `renderFn` is provided, passing a non-string/non-HTMLElement to `handle.mount()` falls back to `String(content)` as innerHTML. This is intentional for simple templating scenarios where no framework is needed.
