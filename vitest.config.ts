import { defineConfig } from 'vitest/config'
import { engineEntryAliases } from '@gwenjs/vite'

export default defineConfig({
  resolve: { alias: engineEntryAliases() },
  test: {
    globals: true,
    environment: 'happy-dom',
    server: { deps: { inline: ['@gwenjs/renderer-core'] } },
  },
})
