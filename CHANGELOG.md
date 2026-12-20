# Changelog

## [0.4.0](https://github.com/gwenjs/renderer-html/compare/renderer-html-v0.3.0...renderer-html-v0.4.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* **module:** module options are an imported value
* **renderer-html:** a world layer with no camera is centred on world (0, 0), no longer top-left.
* core, kit, renderer-core and schema are peers, core 0.2.x is no longer supported
* the render host (gwen:viewports) must be installed, it provides layerManager

### Features

* add the renderer-html:extension service, its hooks and its content adapters ([8839ab7](https://github.com/gwenjs/renderer-html/commit/8839ab7570795c1dcea400c82324709a8a964802))
* declare the renderer-html extension entry (types, constants and hook names only) ([e0f942a](https://github.com/gwenjs/renderer-html/commit/e0f942ae8c9f01128b4db8165394d57a51a38b77))
* empty the slot before each content adapter mounts ([7fd11c4](https://github.com/gwenjs/renderer-html/commit/7fd11c499f0dc4ce25cdc368b8fb961c5b7bfb22))
* **freeze:** freezeCoveredUi pauses the animations of the layer roots under a freezing modal, behind the module flag htmlFreezeCovered ([7d8bfec](https://github.com/gwenjs/renderer-html/commit/7d8bfeca4b01d862374273ab3a74c5f71adf295a))
* handles follow an entity through transform:2d ([bfcf8d6](https://github.com/gwenjs/renderer-html/commit/bfcf8d648a8a4f20ea212dede91b308a947c5837))
* **module:** module options are an imported value ([47ec4b7](https://github.com/gwenjs/renderer-html/commit/47ec4b75dcd82533b2d9b48cbfeb77d876a01982))
* **renderer-html:** apply LayerDef.parallax to world layers ([250d24d](https://github.com/gwenjs/renderer-html/commit/250d24d50b6e656d034ecbcaf7e64ef7423be628))
* require viewportManager and read cameraManager as an optional service ([838df3a](https://github.com/gwenjs/renderer-html/commit/838df3a08c1575a885c6ba1d34638170947181ea))
* validate the options and declare the augmentation and the rendererHtml key in augment.ts ([ced07da](https://github.com/gwenjs/renderer-html/commit/ced07da7e54a97edace93e6614c7319f1a13dfe1))


### Bug Fixes

* **config:** inline plugin-conformance so its import of dist goes through Vite ([7e023f0](https://github.com/gwenjs/renderer-html/commit/7e023f0a00c9afabce827dfa702c0fbfd1aa7894))
* register on the render host and render in the engine:render hook ([1ee71a3](https://github.com/gwenjs/renderer-html/commit/1ee71a398bb8dbe5eba2b27ec6349a695030d5e0))
* **renderer-html:** zoom DOM world layers like renderer-core and centre the camera-less origin ([eb5a9ab](https://github.com/gwenjs/renderer-html/commit/eb5a9ab8bcaaaeb929dd1aea38f43aaa9c8d8169))
* **use-html:** a handle whose scope ended is a no-op ([6a1ff88](https://github.com/gwenjs/renderer-html/commit/6a1ff8851a4c967c154c2616550adf68b7a74858))
* **use-html:** slots of a scope covered by a modal overlay are inert, aria-hidden and stop their events ([aa84179](https://github.com/gwenjs/renderer-html/commit/aa8417929fa2c3bcb841062b4a9aa3dd5c21586e))
* **use-html:** slots of a sleeping keepAlive scene are hidden, inert and stop their events ([af7b219](https://github.com/gwenjs/renderer-html/commit/af7b2196542f8190297dd803cebeaf19ecb92af6))


### Miscellaneous Chores

* move the framework packages to peerDependencies and run the plugin conformance workflow ([7f95ed5](https://github.com/gwenjs/renderer-html/commit/7f95ed574b7507ebff046b43f06b6d74e0dfa80d))

## [0.3.0](https://github.com/gwenjs/renderer-html/compare/renderer-html-v0.2.1...renderer-html-v0.3.0) (2026-04-11)


### Features

* **logging:** propagate logger throughout layers/handles and add architecture docs ([d23dd2e](https://github.com/gwenjs/renderer-html/commit/d23dd2e7eb7103c917f921ee541912eafdf85ac9))


### Bug Fixes

* **review:** rate-limit suspension warn + explicit Map generic ([80823f8](https://github.com/gwenjs/renderer-html/commit/80823f8d1b3f983f13def613162af0b3120b800a))

## [0.2.1](https://github.com/gwenjs/renderer-html/compare/renderer-html-v0.2.0...renderer-html-v0.2.1) (2026-04-11)


### Bug Fixes

* **ci:** Update .github/workflows/ci.yml renaming ([4f25d53](https://github.com/gwenjs/renderer-html/commit/4f25d532bce0cb1bc81728af5e6dd3aa0ad37f6c))
* **ci:** Update .github/workflows/ci.yml status ([e4452de](https://github.com/gwenjs/renderer-html/commit/e4452de17152527190aa2d1bd18959e5e758dbf4))
* **ci:** Update .github/workflows/release.yml ([397973d](https://github.com/gwenjs/renderer-html/commit/397973d2d7487d6d4e3c32f31dea3d7901dd764b))

## [0.2.0](https://github.com/gwenjs/renderer-html/compare/renderer-html-v0.1.0...renderer-html-v0.2.0) (2026-04-11)


### Features

* HTML layer, handle, and renderer service ([b58fd33](https://github.com/gwenjs/renderer-html/commit/b58fd33428f1958002bce81ba06cc11b93be74a5))
* **html-layer:** two-div world layer structure with camera applyTransform ([cd5cca3](https://github.com/gwenjs/renderer-html/commit/cd5cca351914acaa54622b085fcb8dbc1073be8f))
* **html-plugin:** inject camera/viewport managers, apply world transforms per frame ([46115c7](https://github.com/gwenjs/renderer-html/commit/46115c72815eb95a2170237e30fdeb2cd7fc7584))
* **html-renderer-service:** track container size, add applyWorldTransforms ([83ea76e](https://github.com/gwenjs/renderer-html/commit/83ea76ea1c7d2490db131c502efca95fe5c9918d))
* **layer:** add HTMLLayerDef, clearSlots, setLayerVisible, screen+viewportId clip ([3399133](https://github.com/gwenjs/renderer-html/commit/339913333e0d2b058776f1e69195c14e7e5f6687))
* plugin, useHTML composable, and public API ([205dd68](https://github.com/gwenjs/renderer-html/commit/205dd685b56fc63269599e8c22baa004ae9b7a08))
* **plugin:** child logger, viewport hooks, bootstrap static viewports, multi-viewport onRender loop ([bac6d77](https://github.com/gwenjs/renderer-html/commit/bac6d770bab56e5eee84737bd81d74a96f8d2131))
* **service:** replace applyWorldTransforms with applyViewportTransforms, add viewport-scoped methods ([ebe368a](https://github.com/gwenjs/renderer-html/commit/ebe368a1440f50ecbf6dd2dd72f20fc822172953))


### Bug Fixes

* **ci:** add setup pnpm action ([561d3b5](https://github.com/gwenjs/renderer-html/commit/561d3b5482fac96d5183bd797a1467f4a3cfc82b))
* **ci:** deploy docs ([e99fdca](https://github.com/gwenjs/renderer-html/commit/e99fdca00bbd592d2fd6deceab936769bce59118))
* **ci:** OICD release pipeline ([eeeff34](https://github.com/gwenjs/renderer-html/commit/eeeff3462efd2c95e0ad947410d2ff96168a4244))
* **docs+plugin:** split-screen not supported — engine deduplicates by plugin name ([4dfcce7](https://github.com/gwenjs/renderer-html/commit/4dfcce7c06137d29208fd28596f78b2cf85391aa))
* **layer:** export HTMLLayerDef and HTMLLayerTemplate from public API ([852057e](https://github.com/gwenjs/renderer-html/commit/852057ef6e465316add2d1470d8bce5536ec96dd))
* **layer:** replace spread with Array.from for safe Map iteration in clearSlots ([bc17afd](https://github.com/gwenjs/renderer-html/commit/bc17afd9c0b7e3d0c7e530fde6a245cea312fa0e))
* **layer:** reset right/bottom before viewport clip to prevent inset:0 conflict ([48d0a58](https://github.com/gwenjs/renderer-html/commit/48d0a58eea25c30be002e0b6ed5da92120714486))
* **layer:** suspend allocate() on viewport:remove to prevent slot recreation ([efe9cda](https://github.com/gwenjs/renderer-html/commit/efe9cdac29df931ab2f5107fdfb29caab204c652))
* **renderer-html:** address review feedback on camera integration ([75bf712](https://github.com/gwenjs/renderer-html/commit/75bf712f3137490dce7e1c5a6e82f8ef0609ea53))
* resolve lint and format issues ([5fa32d0](https://github.com/gwenjs/renderer-html/commit/5fa32d0c3ead99a74950110c3116cdfde04f00de))
* **service:** forward log to service, guard double-instantiate, clean tracking maps on unmount ([114da3c](https://github.com/gwenjs/renderer-html/commit/114da3ce8ff63d2537fab3b873836e6073dde767))
* **service:** set zIndex and pointerEvents on template layers at instantiation ([3c9f5e5](https://github.com/gwenjs/renderer-html/commit/3c9f5e5b14ec5d66856c96b28d7c60dff475dc07))
* **test:** use DOM query for element identity, remove fragile renderer-core patch ([db5f228](https://github.com/gwenjs/renderer-html/commit/db5f2282ea487dafac8154516393ef24171aa423))

## 0.1.0 (2026-04-09)

### Features

* HTML layer with per-entity slot allocation ([b58fd33](https://github.com/gwenjs/renderer-html/commit/b58fd33))
* HTMLHandle implementing mount, update, setVisible, syncWorldPosition, unmount ([b58fd33](https://github.com/gwenjs/renderer-html/commit/b58fd33))
* HTMLRenderer service via `defineRendererService` with `allocateHandle` extension ([b58fd33](https://github.com/gwenjs/renderer-html/commit/b58fd33))
* `useHTML()` composable with automatic `onCleanup` — works in actors, systems, and scenes ([205dd68](https://github.com/gwenjs/renderer-html/commit/205dd68))
* `HTMLRendererPlugin` wired into engine lifecycle via `engine.hooks` ([205dd68](https://github.com/gwenjs/renderer-html/commit/205dd68))
* `defineGwenModule` integration for `gwen.config.ts` ([205dd68](https://github.com/gwenjs/renderer-html/commit/205dd68))

### Bug Fixes

* Resolve lint and format issues, fix `__dirname` in ESM context ([5fa32d0](https://github.com/gwenjs/renderer-html/commit/5fa32d0))

### Documentation

* VitePress documentation in English and French — guide, API reference, examples ([4563ae6](https://github.com/gwenjs/renderer-html/commit/4563ae6))
* README with badges, project description, and docs link ([ff7900a](https://github.com/gwenjs/renderer-html/commit/ff7900a))
