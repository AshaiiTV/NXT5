# Analyses, draft, planning et scrims

## Analyses

`/tendances` compare les parties sélectionnées. Choisir une rubrique, puis un de ses sous-onglets. Vérifier le nombre de parties et rouvrir les sources avant de retenir une piste. Dans **Drafts & bans**, consulter le classement dans **Bans**, les picks consécutifs dans **Rotations** et la chronologie d’une draft dans **Relecture**. Ces trois vues partagent les filtres des drafts enregistrées.

## Champions et compositions

Dans **Draft & Pool → Champions des joueurs** (`/draft/pool`), **Exporter tous les pools en PNG** télécharge une image qui réunit les champions déclarés de chaque joueur et leur niveau de maîtrise. Les remplaçants et les joueurs inactifs figurent aussi dans le fichier. Les pools vides sont signalés. Le bouton est disponible dès qu’un joueur de l’équipe a déclaré un champion. Pour partager le pool du seul joueur sélectionné, choisir **Exporter la liste en PNG**.

`/draft/compositions` permet de préparer cinq postes, un côté et un plan de jeu ; un champion hors du pool du joueur peut être choisi dans **Autres champions** et porte le badge **Hors pool**. L’aide au choix rapproche le pool et les parties de l’équipe ; la maîtrise déclarée passe avant le nombre de parties. Le taux de victoire ne classe pas les suggestions et les chiffres Mobalytics ne sont pas importés dans NXT5.

## Salle de draft

`/draft/salle` (Draft & Pool → Salle de draft) fait jouer une draft en direct contre le capitaine adverse. Le propriétaire ou le staff crée la salle : adversaire facultatif, notre côté, premier choix, 1 à 5 parties, temps de réflexion par tour (Libre, 30 s ou 60 s) et format Standard ou Fearless. En Fearless, un champion joué est bloqué pour les deux camps jusqu’à la fin de la série.

**Copier le lien adverse** donne le lien du capitaine adverse et **Copier le lien spectateur** celui des spectateurs ; ces liens (`/salle-de-draft`) s’ouvrent sans compte NXT5. Toute personne qui ouvre le lien adverse joue pour le camp adverse. Chaque capitaine confirme que son équipe est prête avant le premier ban ; le chrono démarre quand l’adversaire est prêt.

Les picks et bans enregistrés rejoignent Drafts & bans (**Analyser la draft**) et peuvent être rattachés à une partie importée (**Associer à la partie**). Après la partie, le propriétaire ou le staff peut **Corriger la draft** ; dans **Salles récentes**, **Supprimer la salle** retire définitivement la série et ses picks et bans des analyses.

## Planning

`/planning` réunit disponibilités, séances et précisions hebdomadaires. Une précision enregistrée est visible par toute l’équipe pour la semaine affichée ; le staff partage une note commune. Les séances peuvent être des entraînements, matchs ou débriefs selon les droits du membre.

## Scrims entre équipes

`/scrims` comporte **Trouver un adversaire** pour les propositions des autres équipes et **Mes scrims** pour publier, suivre les réponses et revoir les scrims confirmés. Le staff choisit une date, un niveau et un format de 1 à 5 parties, BO3 ou BO5 ; le formulaire ne demande plus de durée. Confirmer une réponse refuse les autres et crée une séance dans le planning des deux équipes, de deux heures par défaut. Le bot Discord l’annonce si la diffusion et un salon planning sont actifs. Voir [le guide Scrims](../scrims.md).
