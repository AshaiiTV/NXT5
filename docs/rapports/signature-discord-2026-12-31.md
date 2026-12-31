# Signature des annonces Discord illustrées

Le 31 décembre 2026, le [panneau des annonces](../discord-community-announcements.md) a reçu une commande pour conserver uniquement « NXT5 » en pied de message. Elle s’applique à une programmation illustrée avant son échéance et conserve le texte, l’image, les destinataires et l’horaire. Le choix initial reste inchangé pour les autres annonces.

Le serveur lit la signature en verrouillant le lot lors de la prise en charge. Pour la signature courte, il distingue les messages de contenu identique grâce au nom de la pièce jointe. La [migration](../../database/migrations/20261231_discord_community_signature.sql) préserve les anciens reçus.

Les contrôles locaux couvrent le changement réversible, les échéances dépassées, l’annulation, la perte d’un reçu et le rapprochement de deux annonces identiques avec Discord simulé. Le parcours du panneau a été vérifié de 320 à 1 920 pixels.
