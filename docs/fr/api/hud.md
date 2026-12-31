# useHudText()

Affiche un texte dans un coin de l'écran. Vous n'écrivez pas de HTML et ne déclarez pas de layer.

```ts build
import { defineActor } from '@gwenjs/core/actor'
import { onUpdate } from '@gwenjs/core/system'
import { useHudText } from '@gwenjs/renderer-html/hud'

export const Clock = defineActor(() => {
  const text = useHudText('time', 'top-right')
  let time = 0
  onUpdate((dt) => {
    time += dt
    text.set(`TIME ${Math.floor(time)}`)
  })
})
```

Appelez-la dans la factory d'un acteur, d'un système ou d'une scène : `useHudText(name, corner)`, où `corner` vaut `'top-left'` ou `'top-right'`. `set` change le texte.

## Règles

- `name` est un nom pour votre CSS, pas une clé : deux acteurs qui demandent `score` ont chacun leur texte.
- Les textes d'un même coin s'empilent, le premier créé en haut.
- Le texte s'affiche comme vous l'écrivez : les espaces sont gardés, `\n` commence une ligne, un texte long n'est pas coupé, et le HTML reste du texte.
- Un texte vide ne prend pas de place.
- Le texte disparaît avec son propriétaire. Tant que sa scène dort, que son acteur attend dans son pool ou que le jeu met son propriétaire en pause, il est caché et ne prend pas de place. Sous une scène modale, il reste affiché. Une pause faite sous une scène modale compte quand cette scène se ferme. Un texte créé dans le `enter` d'un état de `useStates()` ne voit pas la pause de l'acteur : il reste affiché.
- Un clic sur un texte va au jeu qui est dessous.

La [suite HUD](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/fr/kit/plugin-conformance.md#suite-hud-hud) de GWEN contrôle la place et la vie des textes sur des captures d'écran : dans Chromium, à densité 1 et 2.

## Style

Blanc avec un contour sombre, 22px monospace : il se lit sur tous les fonds. Le style par défaut n'a aucun poids : une règle normale de votre jeu gagne, où que soit votre feuille. Deux règles perdent : une règle dans un `@layer`, et une règle sans spécificité (`*`, `:where(...)`) dans une feuille placée avant.

```css
[data-gwen-hud='score'] {
  color: gold;
}
```

## Le layer

Le renderer crée un layer écran, `gwen:hud`, au premier texte. Son ordre est 100 : un layer de votre jeu d'ordre supérieur passe devant, un layer d'ordre inférieur passe derrière. Un layer de `layers` à l'ordre 100 passe derrière aussi. Un layer de `layerTemplates` à l'ordre 100 peut passer devant : donnez-lui un autre ordre.

Les textes sont fixés à l'écran, pas à un viewport : avec deux viewports ou aucun, ils restent dans les coins de l'écran entier.

## Dans un kit

Un paquet importe `useHudText` depuis `#gwen/hud` et ne nomme aucun renderer, comme [`useBox`](/fr/api/visual#dans-un-kit). Quand deux modules listés implémentent `#gwen/hud`, le jeu doit choisir, avec `contracts: { hud: '@gwenjs/renderer-html' }`.
