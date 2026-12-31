# Programmer une annonce Discord illustrée

Le 31 décembre 2026, le panneau des [annonces communautaires](../discord-community-announcements.md) a reçu un choix entre publication immédiate et programmation à l’heure de Paris. L’administrateur peut joindre une image PNG et sa description, contrôler l’aperçu et annuler une programmation avant l’échéance.

La [migration](../../database/migrations/20261231_discord_community_schedule.sql) conserve les reçus existants. L’aperçu signé lie le texte, l’image, le destinataire et la date. La version 3 du contrat empêche qu’une ancienne API ignore l’heure prévue. La tâche de production vérifie les droits à échéance et utilise le bot déjà installé. Elle ne dépend ni d’un navigateur ouvert ni d’un webhook.

Les [tests serveur](../../src/__tests__/discord-community-announcements.test.ts) utilisent PostgreSQL embarqué et un transport Discord simulé. Ils couvrent les confirmations simultanées, l’annulation, la perte d’accès, une interruption en cours d’envoi et la perte d’un reçu. Les [tests du panneau](../../src/__tests__/community-announcements.test.jsx) couvrent notamment les changements d’heure à Paris et la concordance de l’aperçu. Le parcours a été vérifié avec des données fictives de 320 à 1 920 pixels. Seul un reçu Discord confirme une livraison réelle.
