import { defineConfig } from 'vitest/config'
import { engineEntryAliases } from '@gwenjs/vite'

export default defineConfig({
  resolve: { alias: engineEntryAliases() },
  test: {
    globals: true,
    environment: 'happy-dom',
    // renderer-core keeps #gwen ids in its built files, so Vite loads it.
    // plugin-conformance imports dist/index.js; inlined, that import also goes through Vite,
    // which resolves the #gwen ids of renderer-core with engineEntryAliases.
    server: { deps: { inline: ['@gwenjs/renderer-core', '@gwenjs/plugin-conformance'] } },
  },
})
