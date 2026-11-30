# La signature NXT5 en Three.js sur l’accueil

Le hero utilise les tracés du master soudé présents dans `tools/prisme/soude-geometry.mjs`. La silhouette avec ses deux contre-formes donne son volume aux lettres. Les contours extérieur et intérieur du 5 délimitent les facettes du cristal. Une même rotation déplace tout le mot et préserve la liaison entre le T et le 5.

Sur ordinateur, la sculpture suit le pointeur. Sur téléphone, elle répond au glissement du doigt sur le logo et laisse la page défiler verticalement. Le décor Monolithe place le mot au niveau de l’eau. Le bloc consacré à la création d’un espace et le footer reprennent la composition de la refonte précédente.

Le HTML initial contient une image WebP prise dans le moteur à la pose de repos. Le site charge Three.js après le premier affichage, lorsque le navigateur est disponible. Le mode performance, la préférence de mouvement réduit et l’absence de WebGL conservent cette image. Le moteur partage le cycle de vie du composant `GlassScene` avec le 5 autonome de la dernière invitation.

Les vérifications portent sur le contour, les deux ouvertures, la réponse au pointeur et au toucher, le défilement, la réduction du mouvement et le passage du poster au premier rendu. Les cadrages sont contrôlés en portrait, en paysage court et sur grand écran.
