import { defineConfig } from 'vitest/config'
import { engineEntryAliases } from '@gwenjs/vite'

export default defineConfig({
  resolve: { alias: engineEntryAliases() },
  test: {
    globals: true,
    environment: 'happy-dom',
    // renderer-core keeps #gwen ids in its built files, so Vite loads it.
    // plugin-conformance imports dist/index.js; inlined, that import also goes through Vite,
    // which resolves the #gwen ids of renderer-core with engineEntryAliases. camera-core keeps them too.
    server: { deps: { inline: ['@gwenjs/renderer-core', '@gwenjs/plugin-conformance', '@gwenjs/camera-core'] } },
    projects: [
      // The whole suite: no define, so __GWEN_DEV__ reads its typeof fallback (true).
      { extends: true, test: { name: 'dev', exclude: ['**/node_modules/**', 'tests/**/*.flag-off.test.ts'] } },
      // The dev-only paths again under the prod define.
      {
        extends: true,
        define: { __GWEN_DEV__: 'false' },
        test: { name: 'prod', include: ['tests/released-handle-warn.test.ts'] },
      },
      // The module flag htmlFreezeCovered off, in dev.
      {
        extends: true,
        define: { __GWEN_HTML_FREEZE_COVERED__: 'false' },
        test: { name: 'flag-off', include: ['tests/**/*.flag-off.test.ts'] },
      },
    ],
  },
})
