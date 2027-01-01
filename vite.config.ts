import { defineConfig } from 'vite'
import { resolve } from 'path'
import { fileURLToPath } from 'url'
import dts from 'vite-plugin-dts'
import { engineEntryAliases } from '@gwenjs/vite'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [
    dts({
      include: ['src'],
      outDir: 'dist',
      rollupTypes: false,
      clearPureImport: false,
    }),
  ],
  resolve: { alias: engineEntryAliases() },
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        module: resolve(__dirname, 'src/module.ts'),
        extension: resolve(__dirname, 'src/extension.ts'),
        backdrop: resolve(__dirname, 'src/backdrop.ts'),
        visual: resolve(__dirname, 'src/visual.ts'),
        hud: resolve(__dirname, 'src/hud.ts'),
      },
      formats: ['es'],
    },
    rollupOptions: {
      external: [
        '@gwenjs/core',
        '@gwenjs/kit',
        /^@gwenjs\/.*/,
      ],
    },
  },
})
