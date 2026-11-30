# Outils Prisme

La charte unique est liée dans [les instructions du dépôt](../../AGENTS.md). Le moteur Three.js de [la sculpture Cristal](../../src/pages/home/wordmark-scene.js) partage le tracé de la signature officielle entre la page d’accueil, le mot complet et le 5 isolé.

## Reconstruire les fichiers

Depuis la racine du dépôt avec ses dépendances installées, exécuter les commandes dans cet ordre.

1. `npx playwright install chromium` installe le navigateur de fabrication associé à la version de Playwright du dépôt.
2. `node tools/prisme/render-cristal-masters.mjs` lance un serveur Vite local et capture la première image du vrai moteur Three.js avec Chromium et SwiftShader. La signature et le 5 ont un fond transparent et le reflet dans l’eau est désactivé. Le PNG de la signature mesure 1 600 × 600. Le 5 compact s’inscrit dans 2 048 × 2 048. Les trois posters cadrés utilisent la fenêtre réelle de la scène, en 729 × 665, 1 458 × 1 330 et 2 187 × 1 995.
3. `node tools/prisme/build-assets.mjs` produit les signatures WebP de 320 à 1 280 px, les SVG autonomes, les tracés monochromes pour la gravure, les icônes PWA et les ressources de l’Importer. Pour les onglets du navigateur, `browser-favicon.mjs` reprend le contour et le biseau officiels du 5 en vectoriel. Il génère le SVG, les PNG de 16 et 32 px et les six tailles du fichier ICO.
4. `node tools/prisme/build-campaign.mjs` compose la campagne 16:9 avec le poster du hero et son horizon.
5. `node tools/generate-social-card.mjs` reconstruit le partage Open Graph.

La signature d’interface garde l’alpha du rendu et renforce ses reflets existants sur quelques pixels pour les petites tailles. La version pour fond clair ajoute un filet nuit. Les icônes normales disposent d’une tuile arrondie. Sur la version maskable, tout le 5 s’inscrit dans le disque central de 80 % de la largeur. L’icône Apple possède un fond opaque pour le masque du système.

Les adresses de `/assets/` sont mises en cache un an. Pour remplacer un fichier existant lors d’une nouvelle édition, introduire un nouveau nom et inscrire la redirection de l’ancien dans `tools/seo-build.mjs`.

## Contrôle visuel et géométrie

Avec Vite, `/tools/prisme/glass.html` affiche le 5 et `?variant=wordmark` la signature. Le paramètre `water` affiche le reflet. La page `/tools/prisme/qa.html` présente les composants sur des données fictives et `?loading` montre l’écran de chargement. Ces pages de contrôle restent hors du build de production.

`node tools/prisme/render-sample.mjs /chemin/specimen.png` rend les composants d’export PNG avec un jeu de données fictif.

`soude-geometry.mjs` contient les tracés du gabarit officiel à 1 600 × 600. Le moteur les extrude et les SVG monochromes les emploient directement. Pour faire évoluer le dessin à la source, modifier `derive-soude-geometry.py` puis le relancer avec Python et Shapely.
