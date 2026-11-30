# Lecture des équipes adverses · 30 novembre 2026

Dans **Parties → Équipes**, un coach peut choisir son adversaire, vérifier le bilan de son équipe et retrouver les champions observés plusieurs fois avant une rencontre.

L’annuaire s’ouvre seul. La sélection donne toute la largeur à la fiche. Le retour à la liste conserve la recherche et le tri. La synthèse réunit le bilan, la dernière partie référencée et les champions joués ou bannis à plusieurs reprises. Chaque fréquence garde son propre échantillon. Les apparitions uniques restent dans le classement complet, et les picks connus uniquement par la draft se consultent séparément.

Les rubriques Parties et Drafts conservent les résultats, les compositions, les groupes et les tableaux de picks et bans. Le staff retrouve ses notes sur la fiche.

Le [guide des équipes adverses](../drafter-opponents-prototype.md#consulter-une-équipe-adverse) décrit le parcours.

## Vérification locale

Les 291 tests ciblés de la bibliothèque de parties, du guide et des réponses de l’assistant passent. Le parcours couvre l’ouverture par lien direct, l’historique du navigateur et le changement d’onglet avec ou sans paramètre `team`.

- Le premier passage de la suite complète sous Node 26.13.0 a exécuté **4 909 tests dans 259 fichiers**. Il a signalé 15 échecs dans six fichiers, notamment des délais dépassés et des assertions sur l’annuaire pendant sa refonte.
- Les six fichiers ont ensuite été rejoués sous **Node 24.22.2**, avec un worker et un délai maximal de 60 secondes par test. Les **187 tests des six fichiers** ont réussi. Les 253 autres fichiers avaient réussi au premier passage.
- Sous Node 24.22.2, les contrôles TypeScript et de traduction ont réussi. Le contrôle des traductions couvre 4 124 messages explicites en anglais et en espagnol, paramètres inclus.
- Le build de production a réussi. Le pré-rendu a vérifié 13 pages, la page 404, la désindexation des pages privées, le sitemap et `robots.txt`. Le bac à sable a refusé l’ouverture du WebSocket de développement de Vite pendant le pré-rendu, qui s’est terminé avec le code 0.

## Mesures dans le navigateur

Le même jeu de données fictives a servi aux deux mesures. Il comprend six adversaires, dont une fiche avec neuf parties, six compositions confirmées, cinq relevés de bans complets et un résultat inconnu. Le tableau donne la hauteur du contenu de l’onglet en pixels CSS, hors navigation générale.

| Vue | Avant à 390 px | Après à 390 px | Avant à 1 440 px | Après à 1 440 px |
| --- | ---: | ---: | ---: | ---: |
| Annuaire | 1 549 | 696 | 709 | 613 |
| Fiche de l’adversaire | 2 148 | 970 | 1 340 | 697 |

Les 35 vérifications Playwright couvrent cinq largeurs de 360 à 1 440 px. Elles suivent la recherche, les filtres, les noms longs, l’historique du navigateur, la consultation des parties et des drafts, le retour au clavier, la lecture seule et les vues vides. Le document tient dans la largeur de chaque écran testé. À 360 px, les libellés anglais et espagnols tiennent également dans les champs et les onglets avec leurs compteurs.

Codex a relu les captures du vrai composant dans le cadre connecté avec ces données fictives. L’organisation a désactivé l’accès par abonnement à Claude Code. La tentative de consultation s’est arrêtée avant la lecture des images.
