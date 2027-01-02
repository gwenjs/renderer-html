# useBox() et useImage()

`useBox` dessine une boîte d'une couleur à la pose d'un acteur, et [`useImage`](#useimage) une image. Vous n'écrivez pas de HTML et ne déclarez pas de layer.

```ts build
import { defineActor, useTransform } from '@gwenjs/core/actor'
import { onUpdate } from '@gwenjs/core/system'
import { useBox } from '@gwenjs/renderer-html/visual'

export const Hero = defineActor(() => {
  const transform = useTransform()
  const body = useBox({ w: 20, h: 40, color: '#c81e5a', anchor: [0.5, 1] })
  onUpdate((dt) => {
    transform.translate(60 * dt, 0)
    body.set({ order: transform.world.y }) // plus bas à l'écran, c'est devant
  })
})
```

Appelez-la dans la factory d'un acteur. Un acteur peut avoir plusieurs boîtes. `set` ne change que les champs donnés.

| Champ     | Défaut       | Sens |
|-----------|--------------|------|
| `w`, `h`  | requis       | Taille en unités du monde. Au zoom 1 de la caméra, une unité est un pixel CSS. |
| `color`   | requis       | `#rgb` ou `#rrggbb`. |
| `round`   | `false`      | Dessine une ellipse dans la boîte. |
| `anchor`  | `[0.5, 0.5]` | Le point de la boîte posé sur l'acteur : `[0, 0]` est son coin en haut à gauche, `[1, 1]` son coin en bas à droite. Un nombre sous 0 ou au-dessus de 1 donne un point hors de la boîte. |
| `order`   | `0`          | Le plus haut est devant. 0.5 est entre 0 et 1. À ordre égal, la dernière boîte créée est devant. |
| `opacity` | `1`          | De 0 à 1. |
| `visible` | `true`       | `false` cache la boîte. |

## useImage()

```ts build
import { defineActor } from '@gwenjs/core/actor'
import { defineScene, onPreload } from '@gwenjs/core/scene'
import { preloadImage, useImage } from '@gwenjs/renderer-html/visual'

const SHEET = { kind: 'image', key: 'hero', url: '/hero.png' } as const

export const Hero = defineActor(() => {
  const body = useImage({ image: SHEET, frame: [0, 0, 16, 24], h: 48, pixelated: true })
  body.set({ frame: [16, 0, 16, 24], flipX: true })
})

export const Level = defineScene('level', () => {
  onPreload(() => preloadImage(SHEET))
})
```

Elle a `anchor`, `order`, `opacity` et `visible` comme une boîte, et ces champs. Seul `image` est requis.

| Champ            | Sens |
|------------------|------|
| `image`          | La référence du fichier : `kind`, `key` et `url`. |
| `frame`          | `[x, y, w, h]`, le morceau à dessiner, en pixels du fichier. |
| `w`, `h`         | Taille en unités du monde. Un côté jamais donné suit l'autre, et `set` le recalcule. |
| `repeat`         | `[w, h]` en unités du monde : remplit la boîte de copies de cette taille. |
| `flipX`, `flipY` | Retourne l'image, copies comprises. La boîte ne bouge pas. |
| `tint`           | `#rgb` ou `#rrggbb` : multiplie les couleurs. `undefined` l'enlève. |
| `pixelated`      | Garde des pixels nets. Fixé pour la vie de l'image. |

- Sans `w` ni `h`, la taille est celle du `frame`, ou du fichier entier : une unité pour un pixel. Avec un seul côté, l'autre garde les proportions.
- Avec `repeat`, un côté jamais donné est celui d'une copie. La première copie est dans le coin en haut à gauche de la boîte, et les dernières sont coupées à son bord : une boîte plus petite qu'une copie montre une copie, coupée. Avec `frame`, c'est le morceau qui se répète, pas le fichier.
- Un SVG avec `repeat` est aussi net que l'écran, dans Safari aussi, quels que soient le `width` et le `height` du fichier. Deux cas restent flous quand ils sont affichés avec plus de pixels que le fichier n'en annonce, comme sur la plupart des téléphones : avec une `tint` dans Safari, et avec `frame` dans tous les navigateurs. Pour ceux-là, donnez au fichier un `width` et un `height` de 3 fois la taille d'une copie, et gardez son `viewBox`, ou ajoutez-en un de son ancienne taille. N'allez pas beaucoup plus loin : avec une `tint`, Safari redessine tout le fichier à chaque mouvement de la caméra. Dans Safari, une copie prend au plus 4 millions de pixels, soit 16 Mo : au-delà, elle est moins nette. Avec `repeat`, un SVG animé reste figé sur son premier instant dans Safari : s'il apparaît en fondu, il reste invisible. Il bouge sans `repeat`.
- Avec une `tint`, une image qui tourne reste aussi nette que sans teinte. Chaque couleur est arrondie une fois de plus : 1 ou 2 sur 255. Un pixel de l'écran qui tombe juste entre deux pixels du fichier peut pencher vers l'autre : quelques-uns à certains angles et zooms, beaucoup sur un quart de tour. `#fff` équivaut à aucune teinte. Safari dessine un filtre moins nettement : chaque image teinte y est donc peinte dans son propre canvas. Il prend 4 octets par pixel de son morceau, libérés avec la teinte, et 8 de plus, une seule fois pour tous les acteurs qui montrent ce morceau. Une image dessinée avec moins de pixels que son fichier, ou avec `repeat`, reçoit plutôt un filtre CSS sur son fichier, aussi net. Un morceau qu'une si petite image montre pour la première fois est moins net pendant 10 images du jeu, ou 70 au plus quand les morceaux précédents ont vite changé : si elle défile sans cesse sur de nouveaux morceaux, elle le reste. Safari filtre alors de nouveau chaque fois que l'image ou la caméra bouge : avec 50 images de ce genre ou plus, le jeu passe sous 60 images par seconde. Donc, après 10 images du jeu avec la même couleur, un morceau de 256 sur 256 pixels au plus devient un fichier dans cette couleur, partagé par ses acteurs, et bouge sans rien coûter. Une animation en a un pour chacun de ses morceaux, et les derniers 16 Mo restent en mémoire. Quand les animations de la page en montrent plus en boucle, les images qui bougent restent dans des canvas, un peu moins nettes. À 60 images par seconde, une page peut avoir environ 140 images de ce genre sur un Mac M4 Max, et 5 sur un Mac virtuel lent, quand chacune montre un autre morceau de 256 sur 256 pixels toutes les 2 images du jeu : mesuré dans WebKit le 2 janvier 2027, pas mesuré sur un iPhone. Ces images redeviennent nettes 4 secondes après que les animations en montrent moins. Si le trop-plein revient avant 20 secondes, comme avec une attaque de temps en temps, elles restent douces d'une fois à l'autre, et jusqu'à 30 secondes après la dernière : elles ne passent pas de nettes à douces à chaque attaque. Une image qui s'arrête est nette après 1 seconde, ou après deux fois la plus longue pose de son animation, 4 secondes au plus. Une animation nouvelle, ou jouée une seule fois, n'a pas encore de plus longue pose : 4 secondes. Ce sont des secondes du jeu : une pause ne compte pas. Les images qui bougent dans un menu de pause restent donc douces jusqu'à sa fermeture, mais seulement si les images qui bougent étaient déjà douces au début de la pause, ou si le menu en montre trop lui-même. Dans Safari, changez la couleur d'une foule de temps en temps, pas à chaque image du jeu. Une teinte y rend encore certaines images moins nettes : un GIF, un SVG, et un morceau de plus de 1 024 sur 1 024 pixels. Avec `pixelated`, une image plus petite que son fichier peut garder d'autres pixels que sans teinte. Un WebP ou un PNG animé, ou un GIF dont l'adresse ne finit pas par `.gif`, peut rester figé tant qu'il a une teinte. C'est mesuré dans WebKit sur un Mac, et pas essayé sur un vrai iPhone.
- Après un redémarrage du processus graphique du navigateur, une image avec une `tint` est de nouveau à l'écran, même si elle était masquée. Mesuré dans WebKit sur un Mac. Ce n'est pas prouvé dans Firefox, ni pour un redémarrage pendant que la page est cachée.
- Dans Chromium, une image avec une `tint` est redessinée à chaque image de l'écran tant que la caméra tourne. Travail de tout le navigateur pour une image de l'écran (Apple M4 Max) : 31 ms pour 1 000 images teintées, plus que les 16,7 ms disponibles à 60 Hz, et 9,7 ms sans teinte. Pour 50 images teintées, 3 ms. Dès que la caméra s'arrête, même tournée, 0,6 ms pour 1 000.
- Rien n'est dessiné tant que le fichier n'est pas là. Ensuite l'image s'affiche avec le `frame`, la taille et le retournement du moment. Un `set` d'une autre `image` pas encore chargée cache l'ancienne tout de suite.
- `preloadImage` charge un fichier avant de le dessiner : avec `onPreload`, la première image de la scène le montre. Une image que `@gwenjs/assets` a préchargée est la même, par son `url` : `useImage` et `preloadImage` ne la rechargent pas. Deux cas diffèrent. Quand une scène avec `assets: "release"` la libère, ce qui la dessine la garde, et l'usage suivant la recharge, même après un `preloadImage`. Et un loader du jeu, donné à `createAssetsPlugin({ loaders })` ou par `assets:extension`, fait une image que ces fonctions ne voient pas : elles chargent le fichier elles-mêmes.
- Un fichier qui ne charge pas donne `RENDERER:IMAGE_LOAD_FAILED` : `preloadImage` rejette avec cette erreur, et `useImage` ne dessine rien et l'envoie à `engine.errors`, une fois par chargement, quel que soit le nombre d'acteurs qui montrent le fichier. Le message donne l'url du fichier. Une url `data:` y a un nom court, comme `data:image/png (4022 characters, 3f9a1c)` : son type, sa longueur, et six chiffres qui changent avec le fichier. Un acteur disparu, ou un moteur arrêté, n'envoie rien. Une image qui a échoué ne redemande pas son fichier d'elle-même : donnez-lui une autre `image`, ou créez l'acteur de nouveau.
- Un serveur d'une autre origine doit envoyer `Access-Control-Allow-Origin`. Le navigateur demande un tel fichier deux fois : une fois pour ses pixels, une fois pour le CSS. `@gwenjs/assets` ne précharge que ses pixels : appelez aussi `preloadImage`, sinon la première image de la scène peut ne pas le montrer.
- Un SVG dans une url `data:`, que Vite fait d'un petit fichier, est peint depuis une adresse `blob:`, une seule pour tous les acteurs du moteur. Aucun élément ne contient donc le texte du fichier, et un `set` coûte autant pour un petit que pour un gros, sauf avec `frame` et `repeat` ensemble. L'adresse est libérée à l'arrêt du moteur, ou avant, quand le fichier est oublié et que rien ne le dessine. `@gwenjs/assets` ne la fait pas : appelez aussi `preloadImage`, sinon la première image de la scène peut ne pas montrer le fichier. Si la `Content-Security-Policy` de la page a un `img-src`, ajoutez-y `blob:`. Si elle a un `default-src` sans `img-src`, ajoutez un `img-src` avec les sources de `default-src` et `blob:` : `img-src` remplace `default-src` pour les images. Sans `blob:`, l'image est la même et aucune erreur n'est envoyée, mais le navigateur écrit un refus dans sa console, et chaque `set` copie tout le texte : avec 50 acteurs et un SVG de 600 Ko, 50 à 100 ms pour chaque image du jeu qui les change tous.

## Règles

- En développement, une couleur qui n'est pas `#rgb` ou `#rrggbb` lève `RENDERER:COLOR_INVALID`.
- La boîte bouge, tourne et change d'échelle avec la pose dessinée de son acteur. Un acteur sans transform est en `(0, 0)` : le centre de l'écran quand il n'y a pas de caméra.
- Rien n'est dessiné tant que l'acteur attend dans son pool, que le jeu le met en pause ou que sa scène dort. Sous une scène modale, la boîte reste dessinée. Elle disparaît avec son acteur. Une pause faite sous une scène modale compte quand cette scène se ferme.

## Dans un kit

Un paquet qui dessine importe `useBox`, `useImage` et `preloadImage` depuis `#gwen/visual` et ne nomme aucun renderer. Le build le relie à celui-ci dès que le jeu liste son module : il n'y a rien à régler. Quand un autre module listé implémente aussi `#gwen/visual`, le jeu doit choisir. Sans ce choix, sa config est refusée, même si rien n'importe l'entrée :

```ts
import { defineConfig } from '@gwenjs/app'
import rendererHtml from '@gwenjs/renderer-html/module'
import otherRenderer from '@my-scope/other-renderer/module'

export default defineConfig({
  modules: [rendererHtml(), otherRenderer()],
  contracts: { visual: '@gwenjs/renderer-html' },
})
```

## Le layer

Le renderer crée un layer monde, `gwen:visual`, à la première boîte ou image. Son ordre est 1, et il est sous les layers d'ordre 1 que vous déclarez. Un layer d'ordre 0 ou moins est derrière les boîtes, comme la scène d'un renderer canvas à l'ordre 0, sa valeur par défaut. Les boîtes ne reçoivent aucun clic.

Avec plusieurs viewports, comme dans un écran partagé ou avec une mini-carte, chaque boîte et chaque image est dans tous, avec la caméra de chacun. Le layer `gwen:visual` est celui du premier viewport. Chaque autre viewport a le sien, `gwen:visual:<id du viewport>`, créé quand le viewport arrive et retiré quand il part. Avec un `viewportId` dans les [options](/fr/api/options#viewportid), elles sont dans ce viewport seulement.

Un élément HTML n'est qu'à un seul endroit : chaque viewport de plus demande donc un élément de plus par boîte ou image, et à peu près autant de travail en plus. Travail de tout le navigateur pour une image, dans Chromium (Apple M4 Max), avec un viewport puis deux : 8,6 et 15,2 ms pour 1 000 images qui bougent, 1,4 et 2,1 ms pour 50. Avec un `tint`, seul un viewport dont la caméra tourne le paie : pour 1 000 images, 36 ms dans un viewport, 40 ms avec un second qui est fixe, 72 ms quand les deux tournent. Un fichier est chargé et teinté une seule fois pour tous les viewports. Pour une mini-carte qui n'a pas besoin de tout montrer, donnez un `viewportId` dans les options, et dessinez la carte avec [`useHTML`](/fr/api/) dans son propre layer.

Les boîtes sont comparées à la référence commune de GWEN, un dessin dans un canvas 2D, par sa [suite de dessin](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/fr/kit/plugin-conformance.md#suite-de-dessin-drawing) : dans Chromium, à densité 1 et 2. Une couleur peut différer de 24 sur 255, et plus au bord d'une boîte ronde ou tournée. La suite ne compare pas encore les images de `useImage`.

## Coût

Un jeu qui n'importe pas cette entrée paie moins de 100 octets, et aucun temps. Une boîte immobile ne coûte aucune écriture. Mesuré dans Chromium sur un ordinateur de bureau rapide (Apple M4 Max), thread principal par image : 1 000 boîtes qui bougent prennent 2,7 ms, et 5 000 prennent 12,9 ms, presque toute la durée d'une image à 60 Hz (16,7 ms). Triées par `y`, quand elles se dépassent sans cesse : 6,0 ms pour 1 000, mais 116 ms pour 5 000. Les éléments sont triés une fois par image, et seule une boîte qui en dépasse une autre est déplacée dans la page. Les images de `useImage` coûtent à peu près autant : 2,4 ms pour 1 000 qui bougent, 12,2 ms pour 5 000. Pour 1 000, c'est 3,9 ms quand chacune change aussi de `frame` dix fois par seconde, et 3,1 ms quand chacune a un `tint`, soit un filtre SVG par image. Une teinte coûte plus quand l'image tourne : 1 000 qui tournent prennent 3,4 ms sans teinte, et 9,4 ms avec une. Avec `frame` et `repeat`, chaque nouveau morceau d'un fichier est découpé et encodé une fois : ce temps n'est pas mesuré.
