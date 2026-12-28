# Étendre renderer-html

Un plugin de jeu peut ajouter un comportement à `@gwenjs/renderer-html` sans toucher à ses internes. Le renderer déclare ses points d'extension dans une seule entrée, `@gwenjs/renderer-html/extension`. Une extension nomme le renderer et la version de cette entrée pour laquelle elle a été construite. Le moteur refuse de l'installer si le renderer est absent ou trop ancien.

## Ce que le renderer propose

| Point d'extension | Ce que c'est |
|---|---|
| `renderer-html:extension` | Le service qu'une extension lit dans `setup` : `layer(name)`, `layerNames()`, `allocateHandle(layer, slot)`, `contentAdapters`. |
| `renderer-html:frame` | Hook émis une fois par rendu, après le flush et les transformations de caméra. Charge : `HtmlFrame` (`frameCount`). |
| `renderer-html:layer-added`, `renderer-html:layer-removed` | Hooks émis quand un layer de gabarit apparaît ou disparaît. Le premier est émis aussi pour les layers de [`useBox()`](/fr/api/visual) et de [`useHudText()`](/fr/api/hud). |
| `contentAdapters` | Un registre de `HtmlContentAdapter` : rend un contenu qui n'est ni une chaîne ni un élément (un arbre JSX, par exemple). |

La version de l'entrée est `RENDERER_HTML_EXTENSION_API` : `{ major: 1, minor: 0 }`. Une extension l'écrit en littéraux, pour que le numéro pour lequel elle a été construite soit figé dans son propre build.

## Une extension qui fait pulser un layer

`gwen-html-fx` ajoute une classe à un layer et met à jour une variable CSS à chaque frame. Le CSS du jeu décide de l'allure de la pulsation.

<<< @/../examples/fx-extension/src/index.ts

- `requires.plugins` nomme le renderer avec l'API dont l'extension a besoin. Installer l'extension avant le renderer rejette `CORE:PLUGIN_DEPENDENCY_MISSING` ; l'installer sur un renderer qui n'offre pas l'API pour laquelle elle a été construite (une mineure plus récente, une autre majeure) rejette `CORE:PLUGIN_EXTENSION_API_MISMATCH`. Dans les deux cas `setup` ne s'exécute jamais.
- `setup` lit le service avec `engine.inject("renderer-html:extension")` : la dépendance déclarée garantit qu'il est là.
- Le listener du hook est enregistré dans `setup` : le moteur le retire quand l'extension est retirée. `teardown` défait les changements du DOM.
- Le fichier n'importe que `@gwenjs/renderer-html/extension`, jamais la racine du renderer, un chemin `internal` ni un chemin profond.

## Le manifeste

Une extension est un paquet à part. Elle déclare le renderer en dépendance peer et le liste dans `gwen.extends`.

<<< @/../examples/fx-extension/package.json{json}

La plage peer `^1.0.0` ne peut pas s'installer tant que `@gwenjs/renderer-html` est à `0.3.0`. La plage suit la version du renderer contre lequel vous construisez.

## Ordre et retrait

Installez le renderer d'abord. Le moteur retire une extension avant son renderer : `engine.unuse("@gwenjs/renderer-html")` rejette `CORE:PLUGIN_IN_USE` tant que `gwen-html-fx` est installée. Retirer l'extension laisse le renderer en marche.

L'exemple est compilé contre le paquet construit et exécuté sur un vrai moteur par `tests/docs/fx-extension.test.ts`.
