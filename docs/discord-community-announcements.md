# Annonces communautaires Discord

Dans [Administration → Bot → Publications](https://nxt5.org/admin/bot-discord/publications), cocher les serveurs destinataires, choisir un salon pour chacun puis **Enregistrer les destinations**. Une annonce peut viser jusqu’à dix serveurs, avec un salon par serveur. Aucun salon n’est choisi implicitement.

1. Rédiger l’annonce. **Ajouter une image** accepte un PNG fixe de 3 Mio au plus, limité à 4 096 pixels par côté. Le texte alternatif peut compter jusqu’à 512 caractères.
2. Dans **Moment de l’envoi**, garder **Dès la confirmation** pour publier immédiatement ou choisir **Programmer** et saisir la date et l’heure de Paris dans les 366 prochains jours. Les heures inexistantes ou ambiguës au changement d’heure sont refusées.
3. Cliquer sur **Préparer l’aperçu**. Relire le texte, contrôler l’image, la date et chaque salon. Confirmer avec **Publier sur Discord** ou **Programmer sur Discord** selon le mode choisi.
4. Pour un envoi différé, vérifier sa présence dans **Annonces programmées** après actualisation. Le serveur se charge de l’envoi même lorsque le navigateur et le PC sont éteints. Pour corriger le texte, l’image, la date ou les destinataires, annuler la programmation avant l’échéance puis créer une annonce avec une nouvelle référence.
5. Pour une annonce programmée avec image, **Masquer l’identifiant** laisse uniquement **NXT5** en bas du message Discord. **Afficher l’identifiant** rétablit la signature complète. Le choix reste modifiable avant l’échéance et concerne tous les serveurs de cette annonce. L’identifiant reste disponible dans le panneau.

**Attention aux changements de destinations.** Enregistrer de nouveaux réglages après la programmation bloque les envois prévus avec les anciens réglages. Le bot ne redirige aucune annonce vers un autre salon.

La liste vient des serveurs où le bot est installé, avec pagination Discord. L’absence du serveur communautaire ne bloque pas les autres serveurs ni la rédaction. Le serveur du lien Contact (`https://discord.gg/esPcQAeNWu`, serveur NXT5 `1509552311972790332`) dispose d’un lien d’installation OAuth ciblé quand le bot est absent. Un second lien permet de choisir un autre serveur dans Discord. Ces liens réutilisent les permissions d’installation existantes, dont Administrateur ; l’installation doit être autorisée dans Discord, puis la liste actualisée. Ils ne publient aucun message. `DISCORD_COMMUNITY_GUILD_ID` permet de remplacer le serveur communautaire repéré.

L’aperçu présente chaque serveur et salon ainsi que le texte exact. Après confirmation, chaque destination affiche son propre résultat : envoyée, en attente, en cours, à vérifier ou échec, avec le lien du message lorsqu’il existe. Une réussite partielle ne masque jamais une destination non livrée. Les vingt derniers envois restent visibles dans l’historique repliable.

**Vérifier le résultat** consulte Discord sans renvoyer de message. Pour les envois immédiats, **Préparer la reprise des envois** ouvre un nouvel aperçu puis la confirmation reprend uniquement les envois en attente ou définitivement refusés. Après rechargement, **Reprendre cette annonce** retrouve le texte, le visuel et les destinations depuis l’historique. Terminer ou vider tout brouillon ouvert avant cette action. Si les destinations enregistrées ont changé, les rétablir explicitement avant de préparer la reprise. Les messages déjà confirmés ou incertains ne sont jamais renvoyés.

Le groupe Bot contient Publications puis Statistiques, dans la sidebar et le sélecteur mobile Rubrique. Statistiques conserve `/admin/bot-discord` et ses paramètres de période, sans charger les annonces. `BotPublicationsPage.jsx` accueille `CommunityAnnouncementsPanel.jsx` ; la garde `AdminNavigationContext` protège les brouillons et les opérations en cours lors des changements de rubrique, du retour à l’app et de la déconnexion. La fermeture ou le rechargement de la page protège aussi le brouillon.

## API et installation

Les appels de la page annoncent la version du contrat via `X-NXT5-Announcements-Version: 3`. Un onglet resté ouvert sur l’ancienne interface reçoit une erreur explicite demandant de recharger la page, avant toute lecture Discord ou opération de publication. Copier le brouillon avant de recharger. Les contrôles d’accès administrateur et de contexte de production précèdent cette vérification.

L’endpoint `admin-discord-announcements` exige un administrateur de plateforme authentifié et le contexte de production, avant tout appel Discord. Aucun jeton n’est envoyé au navigateur. Le coupe-circuit `DISCORD_PUBLISHING_ENABLED` reste appliqué. Les identités du bot et de l’application sont comparées avant chaque opération ; les salons sont vérifiés côté serveur.

La migration `discord-community-announcements-20260924-v1` crée les réglages et reçus. La migration suivante, `discord-community-destinations-20260925-v1`, ajoute la sélection JSON versionnée, les lots immuables et l’unicité d’un reçu par référence et serveur. Elle convertit les réglages et reçus historiques, conserve les anciennes colonnes de configuration rendues facultatives et autorise l’état `queued`. Elle est enregistrée dans `tools/migration-runner.mjs`. Appliquer les migrations lors du déploiement avant d’utiliser cette nouvelle version ; l’endpoint renvoie une erreur de maintenance si elles manquent.

La [migration du 31 décembre](../database/migrations/20261231_discord_community_schedule.sql) ajoute l’échéance, la version de configuration, l’annulation et une image par lot dans PostgreSQL. Les anciens lots conservent leur état. Le texte et l’image restent dans le lot administratif pour les reprises. Le journal d’audit contient la référence et des empreintes sans le contenu du message ni les données de l’image.

- `GET` retourne les serveurs et salons, la sélection, les invitations, les programmations en attente et les 50 derniers reçus hors programmations en attente. L’historique affiche 20 reçus. L’index indique `hasImage`, `hideReference` et `scheduledAt` sans télécharger les images.
- `POST signature { reference, hideReference }` définit la visibilité de la référence pour une annonce illustrée à venir. La [migration de signature](../database/migrations/20261231_discord_community_signature.sql) conserve la présentation existante par défaut. Seuls les changements effectifs sont journalisés.
- `POST configure { destinations, reference? }` : enregistrer la liste `{guildId, channelId}`. Pour reprendre une annonce existante, `reference` exige exactement son ensemble immuable et revalide les destinations encore à envoyer.
- `POST preview { reference, content, destinations, scheduledAt?, image? }` renvoie un aperçu signé pour dix minutes. L’échéance UTC à la minute et le PNG avec sa description (`image.dataUrl`, `image.alt`) sont liés au même aperçu que le texte et les destinations.
- `POST publish` reçoit les mêmes paramètres et `previewToken`. Une instruction SQL crée le lot et ses reçus. La présence d’une date future entraîne le statut `scheduled` sans envoi immédiat. Un horaire invalide ou passé est refusé pour un nouveau lot.
- `POST cancel { reference }` annule le lot entier avant échéance et retourne `cancelled`. La référence reste réservée.
- `POST recover { reference, guildId? }` : vérifier tous les reçus ou celui d’un serveur, à leur destination d’origine, même après un changement de réglages. Aucun nouvel envoi.
- `POST restore { reference }` : retrouver le texte, les destinations immuables et leurs résultats pour reprendre une annonce après rechargement. Aucun réglage modifié ni message envoyé.

Une annonce utilise un embed de 4 096 caractères maximum, signé par défaut « NXT5 · référence ». Le Markdown est conservé exactement. Les mentions sont désactivées, et aucun crosspost vers les abonnés d’un salon d’annonces n’est déclenché. Les publications des équipes et leurs réglages restent indépendants.

## Livraison et vérification

En production, [discord-community-dispatch](../netlify/functions/discord-community-dispatch.ts) examine chaque minute jusqu’à trois destinations arrivées à échéance selon l’horloge de la base. Il faut prévoir le délai de déclenchement de la tâche et la latence de Discord. Le bot revalide son identité, les droits de l’administrateur, la configuration et les permissions du salon. Une indisponibilité temporaire avant la prise en charge laisse le reçu en attente. Après une tentative, un refus définitif ou une réponse incertaine bloquent toute nouvelle tentative automatique. Pour une programmation refusée, vérifier le salon et corriger la cause avant de créer une autre annonce.

Une référence de 1 à 80 caractères (`A-Z`, `a-z`, chiffres, point, tiret, underscore) désigne un contenu et un ensemble immuables. Tous les reçus sont enregistrés avant le premier envoi. Le passage atomique `queued` ou `failed` vers `sending` empêche deux appels simultanés d’émettre le même message ; le nonce Discord complète cette protection. Un refus explicite peut être retenté, une réponse perdue reste incertaine. Une vérification cherche le même bot, la référence et l’empreinte du texte parmi les 100 derniers messages. Une absence ne prouve pas que le message n’a pas été livré.

Lorsque la signature est limitée à NXT5, le nom du PNG contient une empreinte calculée à partir de la référence et de l’empreinte de l’image. Ce nom distingue deux annonces de contenu identique sans afficher leur identifiant. Le bot vérifie également le salon, l’auteur, la signature et le texte du message.

Les appels vers les serveurs sont limités en concurrence. Le budget d’envoi conserve les destinations non commencées dans l’état `queued` si la requête approche de sa limite. Elles restent reprenables. Un aperçu expiré ne permet que la réconciliation de reçus déjà tentés, jamais une nouvelle émission.

Les tests utilisent PGlite et un transport Discord simulé. Le contrôle visuel utilise les vrais composants administratifs avec des données fictives, sans appel ni publication sur un serveur réel. Ces contrôles ne constituent pas un test de livraison en production.
