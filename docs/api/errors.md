# Errors

### RENDERER_HTML:FEATURE_DISABLED {#renderer-html-feature-disabled}

A modal overlay with `freezeCoveredUi` opened while the build feature `htmlFreezeCovered` is off.
Dev only: reported on `engine.errors` at level `error`, and nothing is frozen.

Set `features.htmlFreezeCovered = true` in `gwen.config.ts`, or remove `features.htmlFreezeCovered: false`.
