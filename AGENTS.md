# NXT5 - Instructions de projet

## Charte graphique

Règle permanente demandée par l’utilisateur le 17 novembre 2026 : avant **chaque tâche NXT5**, consulter et appliquer les parties pertinentes de la [charte graphique unique NXT5](docs/charte-graphique.md), y compris pour le code ou la documentation. Une tâche sans portée visuelle n’impose pas de modification du design. Pour tout travail visuel, lire ensuite les composants concernés et vérifier le rendu. Ce document du dépôt principal est la source unique pour les couleurs, la typographie, les logos, les surfaces, les états, la densité et le responsive.

Dans l’espace Codex local, éditer uniquement `2026-05-05/utilise-github-pour-examiner-mes-pr/NXT5/docs/charte-graphique.md`, depuis la racine de cet espace. Sa version publiée vit à `docs/charte-graphique.md` sur [GitHub](https://github.com/AshaiiTV/NXT5/blob/main/docs/charte-graphique.md). Les worktrees pointent vers cette source sans créer une seconde copie ; le retrait d’un doublon local ne doit jamais publier la suppression de la charte canonique.

- Réutiliser en priorité `src/components/ui/Core.jsx`, `src/components/brand/BrandAssets.jsx`, les tokens et classes de `src/index.css`.
- Édition Prisme 4.0 du 25 novembre 2026 : la photographie Monolithe signe les campagnes et les ouvertures éditoriales. Dans le hero, utiliser la signature soudée entière en 3D. Conserver le 5 autonome dans la dernière invitation et les autres scènes, et des surfaces opaques pour les données. Le [kit de production](docs/assets/prisme-monolithe/kit-nxt5-prisme-4.0.zip) accompagne la charte.
- Appliquer Prisme : nuit, boutons principaux au dégradé Signature NXT (cyan `#67E8F9`, pervenche `#A5B4FC` à 52 %, lavande `#C4B5FD`) à texte nuit `#020611`, lavande et focus cyan ; magenta réservé aux reflets du logo. Vérifier la cascade réelle : des styles historiques sont neutralisés par `!important`.
- Décisions du 10 et du 11 novembre 2026 : conserver le 5 en vraie 3D et toutes les animations existantes. Dans les scènes à chiffre seul, la sculpture est l’ancien 5 choisi par l’utilisateur (silhouette élancée, biseaux, facettes) ; seules ses couleurs sont accordées à Prisme. Ne pas remplacer les scènes animées par des images fixes ni simplifier les parcours. Le poster reste réservé au chargement, au mouvement réduit et au mode performance. Vérifier le cadrage mobile.
- Décision du 17 novembre 2026 : NXT est un contour lumineux cyan/lavande, le 5 un volume de verre. Les petits formats restent en couleur avec contour renforcé ; ne pas réintroduire un logo blanc plein dans les headers, l’Importer, les emails ou les exports. Dans la version du hero du 30 novembre, présenter sur mobile la signature soudée en un seul volume, puis l’introduction et son action.
- Décisions du 23 novembre 2026 (charte 3.0) : la signature est **soudée**. NXT est en ligature, un seul contour lumineux fait le tour de NXT5, le 5 repose sur la ligne de pied des lettres et le verre naît dans la barre du T. **Le 5 a toujours les couleurs du 5 en vraie 3D**, à toutes les tailles et dans les icônes : ne pas l’éclaircir ni le tirer vers le violet. Cette signature s’applique partout, y compris au contour NXT de la scène d’accueil, qui reprend la ligature. Utiliser `nxt5-soude-*` pour le site, les emails, les exports et l’Importer, `nxt5-soude-interface-*` pour les petits formats, et `soude-icon-*` pour les favicons et icônes. Les anciens logos et leurs générateurs sont supprimés du dépôt : ne pas les réintroduire. Tout fichier servi sous `/assets/` est mis en cache un an : une signature modifiée reçoit de nouveaux noms, et les adresses retirées s’ajoutent à `RETIRED_BRAND_ASSETS` dans `tools/seo-build.mjs`.
- Décision du 23 novembre 2026 : la charte ne décrit que le système en vigueur. Pour la faire évoluer, mettre à jour la section concernée et la table des décisions, puis retirer ce qui n’est plus vrai ; ne pas empiler les versions.
- Décision du 20 novembre 2026 : le dégradé Signature NXT choisi par l’utilisateur s’applique aux actions principales du site et de l’Importer, y compris leurs états de survol, appui et chargement. Réutiliser les tokens partagés ; garder les actions secondaires, destructives et fournisseurs d’authentification dans leurs rôles. Ne pas revenir au violet uni et texte blanc des anciens CTA.
- Adapter les changements au mobile et conserver les états de focus, chargement, erreur et mouvement réduit lorsqu’ils sont concernés.
- Pour une modification des panneaux partagés ou de l’effectif, exécuter `npm run test:layout` (Chromium : `npx playwright install chromium`). Ce contrôle mesure les marges, débordements, chevauchements et le focus de 320 à 1 920 px, dans les deux ordres de chargement CSS. Les marges par défaut de `Surface` appartiennent à la couche `components` de `src/index.css`, après le reset et avant les utilitaires ; ne pas les remettre dans un sélecteur `:where` de priorité nulle.
- Les instructions explicites de l’utilisateur priment sur cette charte. Lorsqu’il demande une évolution de l’identité, la réaliser et mettre à jour le document dans le même travail ; ne pas créer une demande de confirmation supplémentaire pour une décision déjà autorisée.
- Demande explicite du 10 novembre 2026 : appliquer aussi Prisme à `importer-app`, ses icônes et ses contrôles, en préservant ses parcours et sa disposition spécifique.
- Pour un nouveau checkout destiné au travail visuel, conserver ce fichier avec son lien vers la source unique. Ne pas recopier la charte ni recréer son PDF ; retirer les anciennes copies éventuellement apportées par Git. Toute évolution autorisée se fait dans la source unique.

Pour une modification uniquement documentaire, vérifier les liens et la cohérence du contenu. Pour le code, effectuer les contrôles adaptés au changement et les vérifications exigées par le dépôt (`npm run verify` pour le contrôle complet).

## Documentation et traçabilité

Le [sommaire de la documentation](docs/README.md) distingue les guides, tenus à jour dans `docs/`, et les rapports datés. Un travail notable se documente dans `docs/rapports/<sujet>-AAAA-MM-JJ.md`, ajouté en tête de l’index chronologique du sommaire dans la même pull request ; un rapport n’est plus réécrit ensuite. Lorsqu’un changement modifie un comportement décrit par un guide, mettre ce guide à jour dans le même travail. Quelques rapports antérieurs restent dans `docs/` parce que du code, une migration ou la charte graphique citent leur chemin.

## Publications YouTube

Avant de préparer une publication YouTube NXT5 (sujet, script, titre, miniature, description ou analyse des résultats), lire [le guide YouTube](docs/youtube-playbook.md) et appliquer les enseignements pertinents. Distinguer les conseils de leurs auteurs, les hypothèses NXT5 et les résultats réellement mesurés. Mettre à jour ce guide lorsque l’utilisateur apporte de nouvelles références ou décisions ; ne pas transformer les promesses de viralité en faits.

## Mémoire et vérifications ciblées

Enseignements retenus des [trois Reels analysés le 15 octobre 2026](docs/rapports/enseignements-reels-2026-10-15.md) :

- Conserver les décisions durables, leur raison et les preuves utiles dans les guides existants. Rechercher d’abord dans le sommaire ou le graphe, puis lire les sources actuelles pertinentes. Distinguer les faits vérifiés, les hypothèses et le travail restant ; exclure secrets et données privées des notes de reprise.
- Lorsqu’un changement touche un import, une écriture ou un envoi externe, vérifier les scénarios concernés : répétition, interruption, concurrence, délais et révocation des droits pendant le traitement. Adapter les tests au risque réel et préserver quotas, transactions et isolation des données privées.
- Pour l’exploitation, suivre [SECURITY.md](SECURITY.md) et distinguer protections décrites, correctifs locaux et comportement déployé. Choisir cache, index ou infrastructure supplémentaire à partir d’un besoin mesuré.
- Pour un changement de collecte, de traceurs ou de vente, reprendre la [préparation juridique existante](docs/shopify-et-checklist-juridique.md) selon les flux réels. Vérifier également l’accessibilité des parcours modifiés. Une page ou un prompt générés ne constituent pas une preuve de conformité.

## Graphify local

Pour explorer l'architecture, les dépendances ou l'impact d'une modification, consulter le graphe local lorsqu'il existe dans `graphify-out/graph.json`, puis vérifier les fichiers sources cités. Le graphe représente une analyse statique et peut être incomplet ou périmé ; il ne remplace pas les tests ni la lecture du code actuel.

- Installation Windows locale : `$env:USERPROFILE\.codex\tools\graphify\Scripts\graphify.exe` ; compétence Codex : `$graphify`.
- Depuis la racine du dépôt, utiliser PowerShell : `& "$env:USERPROFILE\.codex\tools\graphify\Scripts\graphify.exe" query "nomDuSymbole" --budget 1500` ; `affected "nomDuSymbole" --depth 2` recherche les dépendances inverses.
- Pour créer ou actualiser l'index : même exécutable avec `extract . --code-only --max-workers 4`, puis `cluster-only . --no-label` pour le rapport et la carte. Les exclusions figurent dans `.graphifyignore` ; `graphify-out/` reste hors Git.
- L'installation NXT5 utilise l'extraction locale du code et du SQL, sans fournisseur LLM. Conserver `--code-only` et `--no-label` pour ce flux ; une analyse cloud ou sémantique externe relève d'une demande distincte.
