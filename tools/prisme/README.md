# Fabrication des ressources NXT5 · Lueur Douce

La [charte graphique](../../docs/charte-graphique.md) décrit les usages du logo. Les couleurs, les biseaux et les reflets des signatures viennent de la photographie « Monolithe – Lueur Douce » du 25 novembre 2026. La pointe du 5 dans les signatures détourées provient du portrait de la même série. Le film « Averse » du 30 novembre fournit la scène de l’accueil.

## Signatures et icônes

Les deux masters transparents sont suivis dans le dépôt.

- `public/assets/brand/prisme/nxt5-lueur-douce-source.png` contient le mot complet sur 1 600 × 600 pixels.
- `public/assets/brand/prisme/lueur-douce-cinq-2048.png` contient le chiffre sur 2 048 × 2 048 pixels.
- `tools/prisme/lueur-douce-mot.svg` contient la silhouette vectorielle et ses ouvertures.

Depuis la racine du dépôt, exécuter `node tools/prisme/build-assets.mjs` avec les dépendances du projet installées. La commande produit les signatures transparentes en WebP, les SVG autonomes et leurs variantes monochromes, les images fixes du 5 en 729:665, les icônes du site et les fichiers PNG, ICO et ICNS de l’Importer. La signature compacte renforce les reflets présents sur les arêtes. Le favicon et l’icône masquable utilisent le 5 détouré. La tuile masquable laisse la marge que les systèmes réservent à leur découpe.

Pour reconstruire uniquement le 5 isolé à liseré fin, lancer `node tools/prisme/build-assets.mjs --five-only`. Cette commande écrit les deux WebP carrés (256 et 512 px) et les trois affiches du site (729, 1 458 et 2 187 px) sous le préfixe `lueur-douce-cinq-lisere-fin-`. Les affiches gardent le même cadre que la texture Three.js.

Le fichier `decoupe-source.svg` contient les contours ajustables dans le repère de la photographie. Pour repartir des deux originaux, utiliser Pillow, NumPy et OpenCV avec la commande ci-dessous.

```sh
python3 tools/prisme/extraire-signature.py "/chemin/NXT5-Monolithe-Lueur-Douce-4K.png" "/chemin/NXT5-Monolithe-Lueur-Douce-Telephone.png" /tmp/nxt5-detourage
cp /tmp/nxt5-detourage/lueur-douce-mot.png public/assets/brand/prisme/nxt5-lueur-douce-source.png
cp /tmp/nxt5-detourage/lueur-douce-cinq.png public/assets/brand/prisme/lueur-douce-cinq-2048.png
cp /tmp/nxt5-detourage/*.svg tools/prisme/
node tools/prisme/build-assets.mjs
```

## Scène de l’accueil et partages

Les deux vidéos légères reprennent les 18 secondes du film en H.264, à 30 images par seconde, sans piste audio. Chaque image d’attente reprend la première image du film. Pour régénérer ces médias, fournir le fichier « Averse » 4K avec FFmpeg disponible, puis reconstruire la carte de partage.

```sh
node tools/prisme/build-campaign.mjs "/chemin/NXT5-Monolithe-Lueur-Douce-Averse-4K.mp4"
node tools/generate-social-card.mjs
```

La variable `FFMPEG` permet de préciser le chemin de l’exécutable. L’adresse de chaque nouvelle édition sous `/assets/` doit être distincte, car ces fichiers sont mis en cache un an. Les adresses historiques sont maintenues dans `tools/seo-build.mjs`.

## Vérifier sur le site

L’accueil affiche la photo avant la lecture. Le portrait conserve le cadrage du film au-dessus du titre. Dans la navigation et le pied de page, vérifier le détourage au format réellement affiché. Sur les écrans de chargement et de connexion, vérifier le passage de l’image fixe au 5 animé et la réaction au pointeur. La variante fixe tient compte du mouvement réduit.

Avec le serveur Vite, `/tools/prisme/qa.html?loading` affiche le chargement avec une progression de démonstration et `/tools/prisme/glass.html` permet d’inspecter le 5 seul. Ajouter `?variant=wordmark` pour examiner le mot complet. La commande `node tools/prisme/render-sample.mjs /chemin/specimen.png` génère un export avec des données fictives.
