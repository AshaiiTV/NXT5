import { ASSISTANT_TRANSLATIONS } from './assistant-knowledge-locales';
import { IMPORTER_TUTORIAL_URL } from '../../../shared/importer-tutorial.js';

export type AssistantLanguage = 'fr' | 'en' | 'es';
export function normalizeAssistantLanguage(value: unknown): AssistantLanguage {
  return value === 'en' || value === 'es' ? value : 'fr';
}

export type AssistantAction = {
  label: string;
  path: string;
};

export type AssistantSource = {
  id: string;
  title: string;
  path: string;
};

export type AssistantFaq = {
  question: string;
  triggers: string[];
  answer: string;
};

export type AssistantKnowledgeEntry = AssistantSource & {
  summary: string;
  keywords: string[];
  steps: string[];
  suggestions: string[];
  actionLabel: string;
  faq?: AssistantFaq[];
};

export type AssistantKnowledgeMatch = AssistantKnowledgeEntry & {
  score: number;
};

export const ALLOWED_ASSISTANT_PATHS = [
  '/accueil',
  '/mon-equipe',
  '/gestion-equipe',
  '/bot-discord',
  '/games',
  '/integration',
  '/statistiques',
  '/rapports',
  '/notes',
  '/tendances',
  '/draft/pool',
  '/draft/compositions',
  '/draft/salle',
  '/planning',
  '/scrims',
  '/nexus-rising',
  '/mon-profil',
  '/mon-profil/champions',
  '/mon-profil/pool',
  '/mon-profil/historique',
  '/mon-profil/coaching',
  '/mon-profil/carte',
  '/guide',
  '/parametres',
  '/soutenir'
] as const;

const ALLOWED_PATH_SET = new Set<string>(ALLOWED_ASSISTANT_PATHS);

export const ASSISTANT_KNOWLEDGE: AssistantKnowledgeEntry[] = [
  {
    id: 'importer-video',
    title: 'Tutoriel vidéo NXT5 Importer',
    path: '/guide?section=imports-and-games',
    actionLabel: 'Ouvrir le tutoriel d’import',
    summary: `Le tutoriel vidéo en français montre comment exporter une partie avec NXT5 Importer sur Windows, puis l’ajouter dans NXT5 : ${IMPORTER_TUTORIAL_URL}. Le lien YouTube est aussi disponible dans l’assistant et à côté de l’import.`,
    keywords: ['tuto', 'tutoriel', 'vidéo', 'youtube', 'importer', 'windows', 'exporter', 'première partie'],
    steps: ['Ouvre le lien Tuto vidéo : importer une partie sur Windows. La vidéo en français dure 2 min 31 et s’ouvre sur YouTube dans un nouvel onglet.', 'Garde le client League of Legends ouvert, exporte le fichier JSON avec NXT5 Importer, puis ajoute-le dans Parties.'],
    suggestions: ['Où trouver le tutoriel vidéo pour importer une partie ?', 'Comment importer ma première partie ?'],
    faq: [{ question: 'Où trouver le tutoriel vidéo pour importer une partie ?', triggers: ['tuto', 'tutoriel vidéo', 'vidéo import', 'youtube', 'utiliser importer'], answer: `Regarde le tutoriel NXT5 Importer sur Windows : ${IMPORTER_TUTORIAL_URL}. La vidéo est en français et dure 2 min 31. Utilise aussi le lien Tuto vidéo dans l’assistant, dans Guide → Importer ou près du choix de fichier dans Parties.` }],
  },
  {
    id: 'getting-started',
    title: 'Démarrer sur NXT5',
    path: '/accueil',
    actionLabel: 'Ouvrir l’accueil',
    summary: "L’accueil propose le prochain pas selon ton rôle et l’activité de l’équipe : premiers réglages, partie à relire, disponibilités ou suivi du joueur.",
    keywords: ['commencer', 'débuter', 'première fois', 'guide', 'parcours', 'aide', 'utiliser le site', 'accueil', 'prochain pas'],
    steps: [
      "Crée une équipe ou rejoins-la avec un code temporaire.",
      "Suis le prochain pas proposé sur l’accueil. Les profils joueurs peuvent être préparés dans Gestion de l’équipe ou créés pendant l’import.",
      "Dans Parties, importe le fichier JSON et associe les cinq postes à cinq profils différents avant de confirmer.",
      "Lis le bilan de la partie, puis prépare un débrief avec les points à travailler."
    ],
    suggestions: [
      "Comment importer ma première partie ?",
      "Comment ajouter les joueurs ?",
      "Comment préparer un débrief utile ?"
    ]
  },
  {
    id: 'teams-and-roster',
    title: "Équipe, joueurs et accès",
    path: '/gestion-equipe',
    actionLabel: 'Gérer l’équipe',
    summary: "Mon équipe présente les joueurs et l’encadrement. Gestion de l’équipe permet d’ajouter les profils, de choisir les titulaires et remplaçants, de lier les comptes et de régler les accès.",
    keywords: ['équipe', 'team', 'roster', 'joueur', 'staff', 'main team', 'sub', 'remplaçant', 'riot id', 'opgg', 'invitation', 'lier compte', 'modifier nom', 'accès', 'santé des données', 'fiabilité', "titulaire", "encadrement", "effectif"],
    steps: [
      "Ouvre Gestion de l’équipe depuis la page Mon équipe ou le bouton en haut de l’application.",
      "Ajoute le profil et son poste, puis choisis Titulaire ou Remplaçant dans Effectif.",
      "Associe le bon compte NXT5 au profil joueur lorsque la personne a un compte.",
      "Vérifie le rôle attribué avant de partager un code d’invitation."
    ],
    suggestions: [
      "Comment ajouter un joueur ?",
      "Comment organiser les titulaires et les remplaçants ?",
      "Comment modifier le nom ou le poste d’un joueur ?"
    ],
    faq: [
      {
        "question": "Comment copier le multi OP.GG de toute l’équipe ?",
        "triggers": [
          "copier opgg",
          "copier le multi op gg",
          "multi opgg",
          "op gg main team",
          "opgg équipe",
          "opgg roster",
          "opgg titulaires"
        ],
        "answer": "Dans Mon équipe, Copier le multi OP.GG réunit les titulaires et les remplaçants disposant d’un Riot ID valide. Le staff n’est pas inclus."
      },
      {
        "question": "Pourquoi un joueur a moins de parties ?",
        "triggers": [
          "moins de games",
          "games manquantes",
          "nombre de games différent",
          "adc moins",
          "moins de parties",
          "parties manquantes"
        ],
        "answer": "Le compteur dépend du profil lié à chaque participant importé. Dans Parties, ouvre la partie concernée, puis ses options pour vérifier le joueur associé et son poste. Corrige l’association si le joueur a changé de Riot ID ou si un profil en double a été choisi."
      }
    ]
  },
  {
    id: 'imports-and-games',
    title: "Importer et gérer les parties",
    path: '/games',
    actionLabel: "Ouvrir Parties",
    summary: "Parties réunit les parties importées et leurs bilans. Importer une partie ouvre le choix du fichier. Les corrections restent accessibles depuis les options de chaque partie.",
    keywords: ['import', 'importer', 'json', 'game id', 'games', 'partie', 'side', 'lane', 'profil', 'créer les profils', 'catégorie', 'scrim', 'upload', 'historique', 'import automatique', 'liaison', 'code de liaison', 'collecte automatique'],
    steps: [
      "Pour ne plus rien faire à la main : dans Parties → Importer une partie → Liaison avec l’Importer, lie NXT5 Importer à l’équipe avec un code, puis laisse l’Importer ouvert pendant les customs. Les parties reconnues arrivent seules ; les autres restent à finaliser.",
      "Prépare le fichier .json avec NXT5 Importer. L’aide Pas encore de fichier ? explique comment l’obtenir.",
      "Dans Parties, choisis Importer une partie, puis Choisir mon fichier.",
      "Choisis le côté de ton équipe, vérifie les postes des deux équipes et associe cinq profils différents. Crée les profils manquants depuis l’import si nécessaire.",
      "Donne un nom à la partie et sélectionne au moins une catégorie. Équipe adverse (facultatif) permet de choisir une fiche ou Nouvelle équipe ; confirme ensuite l’import."
    ],
    suggestions: [
      "Pourquoi mon import échoue ?",
      "Comment corriger le joueur associé ?",
      "Comment retrouver une partie importée ?"
    ],
    faq: [
      {
        question: 'Comment importer mes parties automatiquement ?',
        triggers: ['import automatique', 'importer automatiquement', 'lier l’importer', 'code de liaison', 'collecte automatique', 'partie reçue', 'à finaliser'],
        answer: "Dans Parties → Importer une partie → Liaison avec l’Importer, le staff génère un code et le colle dans l’onglet Collecte automatique de NXT5 Importer (valable 15 minutes, une seule fois). Laisse l’Importer ouvert pendant les customs. Les parties reconnues rejoignent la bibliothèque. Celles qui demandent une intervention apparaissent dans Parties à finaliser. Finaliser ouvre le formulaire d’import habituel. Une fois importée ou ignorée, la partie quitte cette liste. La liaison expire après 90 jours et se révoque d’un clic."
      },
      {
        question: 'Où trouver la collecte automatique dans NXT5 Importer 0.4.1 ?',
        triggers: ['importer 0.4.1', 'barre latérale importer', 'où est collecte automatique', 'nouvelle interface importer'],
        answer: 'Dans NXT5 Importer 0.4.1, la barre latérale regroupe Exporter, Collecte automatique, Historique et Paramètres. Dans une fenêtre de moins de 900 px, elle devient une barre supérieure. Le fonctionnement et les raccourcis de la collecte n’ont pas changé depuis la version 0.4.0.'
      },
      {
        question: 'Pourquoi la collecte automatique ignore-t-elle une partie ?',
        triggers: ['collecte ignore', 'partie ignorée', 'partie classée', 'partie normale', 'ranked', 'hors custom', 'partie non collectée'],
        answer: 'Depuis NXT5 Importer 0.4.9, la collecte automatique ne retient que les parties personnalisées (customs). NXT5 ignore aussi toute partie reçue par la liaison qui n’est pas une custom. Une partie classée ou normale peut toujours être ajoutée par l’import manuel du fichier JSON. Vérifie aussi que l’Importer est resté ouvert jusqu’à la fin de la partie et que sa liaison n’a pas expiré.'
      },
      {
        question: 'Comment choisir une équipe adverse pendant l’import ?',
        triggers: ['adversaire pendant l’import', 'équipe adverse à l’import', 'nouvelle équipe à l’import', 'réimport adversaire'],
        answer: 'Après le fichier et le choix de ton côté, utilise Équipe adverse (facultatif) pour sélectionner une fiche ou Nouvelle équipe. La nouvelle fiche et son rattachement sont enregistrés seulement à la confirmation de l’import ; annuler ne crée pas cette fiche adverse. Non renseignée laisse une nouvelle partie sans adversaire et conserve le lien d’une partie réimportée. Si un groupe impose l’adversaire, modifie le lien du groupe pour le changer.'
      },
      {
        question: 'Une catégorie est-elle obligatoire pour importer ?',
        triggers: ['catégorie obligatoire', 'tag obligatoire', 'sans catégorie', 'sans tag'],
        answer: 'Oui. Sélectionne au moins une catégorie avant de confirmer l’import, en plus du côté de ton équipe et des cinq profils joueurs distincts. Le choix d’une équipe adverse reste facultatif.'
      },
      {
        "question": "Pourquoi mon import ne fonctionne pas ?",
        "triggers": [
          "import échoue",
          "import erreur",
          "json refusé",
          "game introuvable",
          "upload bloqué",
          "import bloqué"
        ],
        "answer": "Vérifie tes droits de gestion, le côté choisi, les postes des deux équipes et les cinq profils joueurs différents associés. Les profils manquants peuvent être créés pendant l’import. Utilise un fichier .json récent de NXT5 Importer pour une partie terminée. Si le chargement réussit mais que l’analyse échoue, exporte à nouveau la partie depuis le PC où elle apparaît dans le client LoL."
      },
      {
        question: "Faut-il créer tous les profils avant d’importer ?",
        triggers: ['créer les profils', 'profils manquants', 'profils avant import', 'sans cinq joueurs'],
        answer: "Tu peux commencer l’import sans avoir préparé tous les profils. Après le choix du côté, vérifie les noms et Riot IDs proposés, puis crée les profils manquants dans l’import. Associe ensuite chacun des cinq postes à un profil différent avant de confirmer la partie."
      },
      {
        "question": "Comment corriger un joueur ou un poste ?",
        "triggers": [
          "corriger profil",
          "mauvaise lane",
          "mauvais joueur",
          "assignation",
          "modifier import",
          "mauvais poste"
        ],
        "answer": "Dans Parties, ouvre la partie puis ses options de gestion. Vérifie le côté, les postes et les joueurs associés avant d’enregistrer. Les bilans et analyses utilisent ensuite ces associations corrigées."
      }
    ]
  },
  {
    id: 'opponents',
    title: 'Préparer les équipes adversaires',
    path: '/games?view=teams',
    actionLabel: 'Ouvrir les équipes adversaires',
    summary: 'Dans Parties → Équipes, choisis un adversaire pour lire notre bilan contre lui, la dernière partie référencée et les champions joués ou bannis à plusieurs reprises. La fiche donne accès aux notes du staff, aux parties, aux groupes et aux drafts liées.',
    keywords: ['équipe adverse', 'équipes adversaires', 'fiche adversaire', 'fiches adversaires', 'dossier adversaire', 'rattacher une partie', 'associer un adversaire', 'enregistrer l’adversaire', 'équipe adverse du groupe', 'lien du groupe', 'sans drafter', 'scouting'],
    steps: [
      'Sélectionne ton équipe, puis ouvre Parties → Équipes. Le staff peut ajouter une fiche avec un nom et des notes facultatives.',
      'Dans le détail d’une partie, ouvre Équipe adverse et choisis une fiche existante ou Créer une équipe adverse.',
      'Clique sur Enregistrer l’adversaire. Pour une séance entière, ouvre le groupe dans Parties → Groupes, choisis Équipe adverse du groupe puis Enregistrer le lien.',
      'Dans Synthèse, consulte les choix répétés et leurs parties sources. Ouvre les classements complets pour retrouver aussi les champions observés une seule fois.'
    ],
    suggestions: ['Comment rattacher une partie à une équipe adverse ?', 'Faut-il un lien Drafter pour associer un adversaire ?', 'Que comptent les fréquences d’une fiche adversaire ?'],
    faq: [
      {
        question: 'Comment rattacher une partie à une équipe adverse ?',
        triggers: ['rattacher une partie à une équipe adverse', 'associer un adversaire', 'enregistrer l’adversaire', 'créer une équipe adverse'],
        answer: 'Dans Parties, ouvre la partie puis Équipe adverse. Choisis une fiche existante ou Créer une équipe adverse, puis clique sur Enregistrer l’adversaire : créer la fiche seul ne rattache pas la partie. Le staff peut modifier ce lien. Pour le retirer, choisis Aucune équipe adverse et enregistre. Si l’adversaire dépend d’un groupe, ouvre les groupes indiqués pour modifier leurs liens. Retrouve ensuite les parties rattachées dans Parties → Équipes.'
      },
      {
        question: 'Faut-il un lien Drafter pour associer un adversaire ?',
        triggers: ['sans drafter', 'sans lien drafter', 'drafter obligatoire', 'lien drafter pour associer'],
        answer: 'Non. Dans le détail de la partie, Équipe adverse permet de choisir ou créer une fiche et d’enregistrer l’adversaire sans lien Drafter. Inversement, une draft peut être rattachée à la partie sans fiche adversaire. Les deux associations sont facultatives et indépendantes.'
      },
      {
        question: 'Que comptent les fréquences d’une fiche adversaire ?',
        triggers: ['fréquences d’une fiche adversaire', 'champions observés', 'bans des drafts liées', 'viennent les champions d’une fiche adverse'],
        answer: 'Dans Parties → Équipes, chaque partie rattachée compte une fois, même dans plusieurs groupes. Les champions joués viennent des participants ; Choix de draft non confirmés en partie présente séparément les picks d’une draft liée quand les données de champions sont incomplètes. Les fréquences de bans utilisent les drafts liées à ces parties avec leurs cinq bans renseignés ou explicitement non utilisés. Les données manquantes restent exclues du calcul concerné : ouvre Comprendre ces chiffres et les parties sources.'
      },
      {
        question: 'Comment associer une équipe adverse à un groupe ?',
        triggers: ['adversaire à un groupe', 'équipe adverse du groupe', 'lier un groupe', 'adversaire du scrim'],
        answer: 'Dans Parties → Groupes, ouvre le groupe puis Équipe adverse du groupe. Le staff choisit une fiche ou crée une équipe, puis clique sur Enregistrer le lien. Créer la fiche seul ne lie pas le groupe. Le lien s’applique aux parties présentes et à celles ajoutées ensuite. Si une partie appartient à plusieurs groupes liés, ils doivent désigner le même adversaire ; un conflit est refusé sans modification partielle.'
      },
      {
        question: 'Que devient l’adversaire des parties si je retire le lien du groupe ?',
        triggers: ['retirer le lien du groupe', 'supprimer le groupe', 'retirer une partie du groupe', 'adversaire imposé par un groupe'],
        answer: 'Retirer le lien du groupe, retirer une partie du groupe ou supprimer le groupe conserve l’adversaire déjà associé aux parties. Pour le modifier, vérifie d’abord les autres groupes liés : tant qu’un groupe impose l’adversaire, le détail de la partie renvoie vers ce groupe. Après retrait de ces liens, le staff peut modifier l’adversaire depuis la partie. Le lien Drafter reste indépendant.'
      },
      {
        question: 'Comment parcourir le dossier d’une équipe adverse ?',
        triggers: ['parcourir le dossier', 'onglets fiche adverse', 'résultats contre un adversaire', 'drafts du dossier'],
        answer: 'Dans Parties → Équipes, choisis un adversaire dans l’annuaire. Synthèse réunit le bilan de notre équipe, la dernière partie référencée et les champions joués ou bannis dans au moins deux parties documentées. Les classements complets incluent les apparitions uniques et indiquent la couverture de chaque fréquence. Ouvre Parties pour filtrer les résultats ou retrouver un groupe, et Drafts pour consulter les tableaux et leur source.'
      }
    ]
  },
  {
    id: 'match-drafter',
    title: 'Rattacher une draft Drafter à une partie',
    path: '/games',
    actionLabel: 'Ouvrir les parties',
    summary: 'Le détail d’une partie propose Draft de la partie (facultatif) pour vérifier un lien public Drafter.lol puis enregistrer ses picks et bans. Le staff peut ajouter, remplacer ou détacher cette draft.',
    keywords: ['lien drafter', 'import drafter', 'importer drafter', 'drafter.lol', 'vérifier la draft', 'rattacher la draft', 'draft de la partie', 'remplacer la draft', 'détacher la draft', 'draft détachée de sa partie'],
    steps: [
      'Dans Parties, ouvre la partie puis Drafting → Ajouter une draft.',
      'Colle le lien public Drafter.lol de la bonne game. L’aperçu s’ouvre automatiquement.',
      'Choisis le Côté de notre équipe. Les picks et bans disponibles sont déjà renseignés.',
      'Clique sur Rattacher la draft pour enregistrer. Utilise Analyser cette draft pour consulter Drafts & bans dans Analyses ; la fiche adversaire reste facultative.'
    ],
    suggestions: ['Comment importer un lien Drafter dans une partie ?', 'Que devient une draft remplacée ou détachée ?', 'Pourquoi mon lien Drafter ne fonctionne pas ?'],
    faq: [
      {
        question: 'Comment importer un lien Drafter dans une partie ?',
        triggers: ['importer un lien drafter', 'importer drafter', 'rattacher la draft', 'vérifier la draft'],
        answer: 'Avec les droits du staff, ouvre la partie dans Parties puis Draft de la partie (facultatif). Colle le lien public Drafter.lol pour charger automatiquement les picks et bans disponibles. Choisis le Côté de notre équipe puis Rattacher la draft. L’aperçu seul ne sauvegarde rien. Aucune fiche adversaire n’est requise.'
      },
      {
        question: 'Faut-il une équipe adverse pour importer une draft ?',
        triggers: ['équipe adverse pour importer une draft', 'draft sans équipe adverse', 'fiche adverse obligatoire'],
        answer: 'Non. Dans Draft de la partie (facultatif), tu peux vérifier le lien Drafter, choisir le côté de ton équipe et rattacher la draft sans créer de fiche adverse. Le bloc Équipe adverse de la partie permet séparément de choisir ou créer une fiche, puis d’enregistrer l’adversaire. Ces deux liens restent facultatifs et indépendants.'
      },
      {
        question: 'Que devient une draft remplacée ou détachée ?',
        triggers: ['remplacer la draft', 'détacher la draft', 'draft remplacée', 'draft détachée', 'draft détachée de sa partie'],
        answer: 'Depuis la partie, le staff peut choisir Remplacer la draft et vérifier le nouveau lien avant de l’enregistrer, ou Détacher la draft puis confirmer le détachement. L’ancienne draft reste dans l’historique d’Analyses → Drafts & bans, sans lien avec cette partie. Le détachement ne supprime ni la partie ni son association à une équipe adverse.'
      },
      {
        question: 'Pourquoi mon lien Drafter ne fonctionne pas ?',
        triggers: ['lien drafter ne fonctionne pas', 'lien drafter invalide', 'drafter inaccessible', 'erreur drafter'],
        answer: 'Vérifie que le lien mène à une draft publique sur Drafter.lol et à la bonne game. NXT5 utilise les données déjà enregistrées et recherche les bans manquants auprès de Riot si la partie est accessible. Les bans faits uniquement sur Drafter peuvent rester inconnus. Après un aperçu valide, choisis le côté de ton équipe et enregistre. NXT5 ne complète pas les picks ou bans manquants par supposition.'
      }
    ]
  },
  {
    id: 'statistics',
    title: "Lire le bilan d’une partie",
    path: '/games',
    actionLabel: "Voir les parties",
    summary: "Résumé réunit les compositions, la courbe d’or, la carte des éliminations et les moments clés. Comment lire ces données explique les repères et les données manquantes.",
    keywords: ['statistiques', 'stats', 'kda', 'kp', 'cs10', 'cs20', 'diff10', 'diff20', 'or', 'vision', 'build', 'objectif', 'timeline', 'groupe', "bilan", "chronologie", "écart", "sbires", "moments clés", "débrief de la partie", "carte des éliminations", "face-à-face", "drafting", "comment lire ces données"],
    steps: [
      "Dans Parties, recherche puis ouvre la partie qui t’intéresse.",
      "Dans Résumé, lis le résultat et les compositions, puis parcours la courbe d’or, la carte des éliminations et les moments clés. Sur la carte, filtre par équipe ; dans les moments clés, choisis une phase.",
      "Utilise Face-à-face pour comparer les joueurs et Drafting pour consulter les choix de champions.",
      "Dans Notes, choisis Nouvelle note pour écrire sur cette partie."
    ],
    suggestions: [
      "Comment lire l’écart à 20 minutes ?",
      "Comment créer un groupe de parties ?",
      "Comment passer du bilan à un débrief ?"
    ],
    faq: [
      {
        "question": "Comment lire les écarts à 10 et 20 minutes ?",
        "triggers": [
          "diff10",
          "diff20",
          "écart lane",
          "cs10",
          "cs20",
          "écart à 20",
          "écart à 10"
        ],
        "answer": "CS 10 et CS 20 indiquent les sbires et monstres éliminés à 10 et 20 minutes. Dans Face-à-face, sélectionne un rôle pour consulter les repères disponibles des deux joueurs. Compare ces valeurs avec l’or, les morts et les moments clés du résumé. Une donnée absente reste affichée « — »."
      },
      {
        question: 'Comment lire les cinq duels par poste ?',
        triggers: ['cinq duels', 'duels par poste', 'face à face postes', 'couleur des côtés'],
        answer: 'Dans Face-à-face, ouvre le détail de chaque poste pour comparer les deux joueurs. Les valeurs se lisent côté bleu puis côté rouge ; la flèche indique le côté devant. Un tiret signale une donnée indisponible.'
      }
    ]
  },
  {
    id: 'reviews',
    title: "Notes de l’équipe",
    path: '/notes',
    actionLabel: "Ouvrir les notes",
    summary: "Les débriefs enregistrés se lisent dans le résumé des parties liées. Le coach et les joueurs écrivent leurs observations dans Notes.",
    keywords: ["review","rapport","décision","notes","game source","bibliothèque","staff","groupe","créer review","modifier review","débrief","debrief","préparer un débrief","parties liées","engrenage","gérer ce débrief","analyse automatique","titre du groupe"],
    steps: ["Dans Parties, ouvre le Résumé pour relire les débriefs enregistrés.", "Dans Notes, choisis Nouvelle note et écris tes observations.", "Associe les autres parties concernées si nécessaire.", "Enregistre la note pour la partager avec l’équipe."],
    suggestions: [
      "Que mettre dans un débrief ?",
      "Où trouver Dupliquer et Supprimer pour un débrief ?",
      "Pourquoi le débrief reprend-il le nom du groupe ?"
    ],
    faq: [
      {
        "question": "Que mettre dans un débrief ?",
        "triggers": [
          "quoi écrire review",
          "contenu review",
          "review utile",
          "notes staff",
          "débrief utile",
          "mettre dans un débrief"
        ],
        "answer": "Garde le débrief court : une décision utile, un point à vérifier et une action observable pour la prochaine partie. Lie les parties concernées pour permettre à l’équipe de vérifier les observations."
      },

  {
    "question": "Où trouver Dupliquer et Supprimer pour un débrief ?",
    "triggers": [
      "dupliquer un débrief",
      "supprimer un débrief",
      "gérer ce débrief",
      "engrenage du débrief"
    ],
    "answer": "Dans Notes, utilise Modifier ou Supprimer selon tes droits. Pour reprendre une observation dans une autre note, copie son texte dans Nouvelle note."
  },
  {
    "question": "Pourquoi le débrief reprend-il le nom du groupe ?",
    "triggers": [
      "nom du groupe",
      "titre du groupe",
      "titre du débrief"
    ],
    "answer": "Les anciens débriefs de groupe conservent leur titre. Pour une nouvelle note, choisis ton titre et associe les parties concernées."
  },
  {
    "question": "Où retrouver l’analyse automatique d’un débrief ?",
    "triggers": [
      "analyse automatique du débrief",
      "retrouver l’analyse automatique",
      "notes avant analyse"
    ],
    "answer": "Dans Parties, ouvre le Résumé de la partie. Tu y retrouves les débriefs enregistrés et les écarts par poste en or, dégâts et vision."
  }

    ,
{
  "question": "Comment réunir plusieurs parties dans un débrief ?",
  "triggers": [
    "réunir plusieurs parties",
    "débrief plusieurs parties",
    "regrouper des parties dans un débrief"
  ],
  "answer": "Dans Notes, choisis Nouvelle note, associe les parties concernées (20 au maximum) et enregistre."
}
]
  },
  {
    id: 'trends',
    title: "Analyser plusieurs parties",
    path: '/tendances',
    actionLabel: "Ouvrir Analyses",
    summary: "Analyses rapproche les résultats de plusieurs parties dans Synthèse, Évolution, Comparer, Statistiques, Champions, Drafts & bans et Style de jeu. Statistiques compare les joueurs. Style de jeu relie les habitudes observées aux pistes de travail. Les filtres de période et de catégorie définissent les parties étudiées. Drafts & bans dispose de ses propres filtres pour les drafts Drafter enregistrées.",
    keywords: ['tendances', 'winrate', 'blue side', 'red side', 'identité', 'pattern', 'rôle moteur', 'bloc', 'contexte', 'filtre', 'game à review', "analyses", "taux de victoire", "côté bleu", "côté rouge", "parties"],
    steps: [
      "Choisis la période et la catégorie de parties à analyser.",
      "Commence par la synthèse, puis regarde les détails utiles à ta question.",
      "Compare les résultats des côtés bleu et rouge avec le nombre de parties jouées.",
      "Ouvre les parties associées avant de retenir une conclusion."
    ],
    suggestions: [
      "Comment lire le taux de victoire par côté ?",
      "Comment choisir les parties à analyser ?",
      "Comment retrouver une partie derrière un indicateur ?"
    ]
  },
  {
    id: 'champion-analysis',
    title: 'Analyser les champions joués',
    path: '/tendances?rubrique=draft',
    actionLabel: 'Ouvrir Analyses',
    summary: "Dans Analyses, Champions permet de chercher un champion, de filtrer par rôle et de retrouver les parties derrière ses résultats.",
    keywords: ['analyses champions', 'analyser', 'champions', 'champions joués', 'rechercher un champion', 'filtrer rôle', 'défaites', 'associations alliées', 'comparer champions'],
    steps: [
      "Dans Analyses, choisis la période et la catégorie, puis ouvre Champions.",
      "Recherche un champion ou filtre le rôle, puis sélectionne le champion à examiner.",
      "Ouvre Voir les parties ou Revoir les défaites pour retrouver les données sources.",
      "Dans Comparer et approfondir, examine les autres champions au même rôle, les adversaires et les associations alliées. Un petit nombre de parties appelle à la prudence."
    ],
    suggestions: ['Comment retrouver les défaites d’un champion ?', 'Comment comparer les champions au même rôle ?', 'Les associations prouvent-elles une synergie ?'],
    faq: [{
      question: 'Les associations alliées prouvent-elles une synergie ?',
      triggers: ['associations alliées', 'prouvent une synergie', 'synergie démontrée'],
      answer: "Les associations alliées décrivent des champions joués ensemble dans la sélection. Elles ne démontrent pas une synergie ni l’effet d’un champion sur le résultat. Ouvre les parties sources et tiens compte du nombre de résultats connus."
    }]
  },
  {
    id: 'drafter-analysis',
    title: 'Analyser les drafts et les bans',
    path: '/tendances?rubrique=drafts',
    actionLabel: 'Ouvrir Drafts & bans',
    summary: 'Dans Analyses → Drafts & bans, examine les bans contre nous ou nos bans, les options touchées et les rotations de picks. Les drafts Drafter enregistrées restent consultables sans partie liée, avec leur ordre de sélection lorsqu’il est vérifiable.',
    keywords: ['drafts & bans', 'analyse drafter', 'analyser les drafts', 'ordre des picks', 'ordre des bans', 'ordre de sélection', 'premier pick global', 'phases de bans', 'drafts sans partie', 'fréquences de draft', 'bans contre nous', 'nos bans', 'rôle concerné', 'rotations', 'qui perd des options'],
    steps: [
      'Ouvre Analyses → Drafts & bans après avoir rattaché une draft depuis le détail d’une partie.',
      'Dans Bans à analyser, choisis Contre nous ou Les nôtres. Ouvre Affiner le périmètre pour choisir le côté, l’adversaire, le rattachement à une partie, le patch ou le format.',
      'Recherche un champion banni ou ouvre Filtrer le classement pour choisir une phase ou un rôle. Sélectionne un champion pour consulter les observations et les drafts sources.',
      'Consulte les rotations de nos picks, puis déplie Ordre des picks et des bans pour choisir une Draft à revoir. Les rangs de sélection ne sont pas les rôles joués.'
    ],
    suggestions: ['Comment consulter l’ordre des picks et des bans ?', 'Pourquoi l’ordre de sélection est-il indisponible ?', 'Que signifient les fréquences et le premier pick global ?'],
    faq: [
      {
        question: 'Comment retrouver une draft sans partie liée ?',
        triggers: ['retrouver une draft sans partie liée', 'drafts sans partie liée', 'draft sans partie'],
        answer: 'Dans Analyses → Drafts & bans, ouvre Affiner le périmètre puis choisis Sans partie liée dans Drafts incluses. Vérifie aussi le filtre Équipe adverse liée : Toutes les équipes et sans équipe ou Sans équipe liée permet de retrouver cet historique. Déplie Ordre des picks et des bans, choisis la Draft à revoir puis ouvre sa source Drafter. Remplacer ou détacher une draft conserve cet instantané ; aucune partie ni aucun résultat ne sont créés.'
      },
      {
        question: 'Comment consulter l’ordre des picks et des bans ?',
        triggers: ['ordre des picks', 'ordre des bans', 'chronologie de draft'],
        answer: 'Dans Analyses → Drafts & bans, déplie Ordre des picks et des bans puis sélectionne une Draft à revoir. L’ordre est reconstitué depuis les emplacements finaux vérifiés de Drafter et le premier camp de sélection. Il ne décrit pas les corrections ni leurs horaires pendant la draft. Les phases de picks et bans sont affichées par côté ; les rôles réellement joués restent distincts. Tu peux rouvrir la source Drafter et la partie liée si elle existe.'
      },
      {
        question: 'Pourquoi l’ordre de sélection est-il indisponible ?',
        triggers: ['ordre de sélection indisponible', 'ordre indisponible', 'ordre non vérifié'],
        answer: 'L’ordre reste indisponible si l’import ne contient pas de preuve vérifiée des emplacements, si le format n’est pas pris en charge ou si les picks sont incomplets. Depuis la partie, le staff peut choisir Remplacer la draft, coller le lien puis Vérifier la draft, choisir son côté et enregistrer avec Remplacer la draft liée. L’aperçu seul ne met pas l’historique à jour, et un format inconnu peut rester indisponible. Les picks et bans disponibles restent consultables, sans inventer une chronologie ni déduire l’ordre des rôles joués.'
      },
      {
        question: 'Que signifient les fréquences et le premier pick global ?',
        triggers: ['premier pick global', 'fréquences de draft', 'phases de bans'],
        answer: 'Les fréquences de Drafts & bans décrivent uniquement les drafts enregistrées et sélectionnées, avec un nombre de drafts exploitables propre à chaque mesure. Les données incomplètes sont exclues du calcul concerné. Le premier pick global compte seulement les drafts où le camp analysé ouvre la sélection ; les choix n° 1 à 5 désignent ses propres emplacements, pas les rôles. Ces observations ne prouvent ni une préférence durable ni l’efficacité d’un choix.'
      },
      {
        question: 'Comment analyser les bans contre nous et les rôles concernés ?',
        triggers: ['bans contre nous', 'rôles concernés', 'rôle concerné', 'qui perd des options', 'pression sur les pools'],
        answer: 'Dans Analyses → Drafts & bans, choisis Contre nous ou Les nôtres dans Bans à analyser. Recherche un champion ou ouvre Filtrer le classement pour régler Phase des bans et Rôle concerné. Ouvre un champion pour voir les phases, les joueurs et rôles concernés, les choix observés au même poste et les drafts sources. Qui perd des options ? rapproche les bans des pools déclarés actuels, pas de leur état historique. Un rôle provient de parties compatibles ou, pour les bans adverses, des pools actuels ; les données ne prouvent ni l’intention du ban ni un remplacement garanti. Chaque taux garde son propre échantillon.'
      },
      {
        question: 'Comment lire les rotations de picks ?',
        triggers: ['rotations de picks', 'rotation de sélection', 'notre position dans la sélection', 'picks consécutifs'],
        answer: 'Dans Analyses → Drafts & bans, À quelle rotation joue-t-on nos champions ? regroupe nos picks consécutifs avant de rendre la main. Choisis Notre position dans la sélection selon que nous avons le premier pick ou que nous y répondons. Les rôles retrouvés exigent une partie liée compatible ; des champions absents ou différents empêchent leur attribution. Vérifier cette rotation ouvre les drafts sources. Les rangs de sélection ne sont pas les rôles joués et ne mesurent pas l’efficacité des choix.'
      }
    ]
  },
  {
    id: 'champion-pool',
    title: "Champions des joueurs",
    path: '/draft/pool',
    actionLabel: "Voir les champions",
    summary: "Le pool de champions rassemble les choix de chaque joueur. Les niveaux de maîtrise et les statuts aident l’équipe à préparer ses compositions.",
    keywords: ['champion pool', 'pool', 'champion', 'tier', 'maîtrise', 'confiance', 'situationnel', 'validation', 'développement', 'locke', 'pick', "niveau", "entraînement", "champions"],
    steps: [
      "Choisis le joueur et son poste.",
      "Ajoute un champion et indique son niveau de maîtrise réel.",
      "Utilise le statut pour distinguer un choix maîtrisé, situationnel, à valider ou en entraînement.",
      "Retrouve ensuite ces champions dans les compositions."
    ],
    suggestions: [
      "Comment indiquer le niveau de maîtrise d’un champion ?",
      "À quoi servent les statuts ?",
      "Comment utiliser ces champions dans une composition ?"
    ],
    faq: [{
      question: "Comment exporter tous les pools de champions en PNG ?",
      triggers: ["exporter tous les pools", "tous les champion pools", "pools en png", "pools de champions en png"],
      answer: "Dans Draft & Pool → Champions des joueurs, choisis Exporter tous les pools en PNG. L’image réunit les pools déclarés de l’effectif, y compris les remplaçants et les joueurs inactifs. Le bouton est disponible dès qu’un joueur de l’équipe a déclaré un champion."
    }]
  },
  {
    "id": "compositions",
    "title": "Préparer les compositions",
    "path": "/draft/compositions",
    "actionLabel": "Ouvrir les compositions",
    "summary": "Prépare les cinq champions et le plan de jeu de ton équipe. L’aide au choix compare le pool du joueur et ses parties dans l’équipe ; les réponses adverses restent des pistes à vérifier.",
    "keywords": [
      "compo",
      "composition",
      "composition adverse",
      "adversaires",
      "draft",
      "nos drafts",
      "leur draft",
      "leurs drafts",
      "pick",
      "ban",
      "side",
      "counter",
      "drag drop",
      "aide au choix",
      "aide au choix des champions",
      "choix de champions",
      "choix disponibles",
      "champion absent",
      "champion manquant",
      "adversaire",
      "patch",
      "catégorie",
      "classement",
      "mobalytics",
      "brouillon",
      "enregistrer composition"
    ],
    "steps": [
      "Nomme la composition et choisis le joueur et le champion pour chacun des cinq postes.",
      "Ouvre Aide au choix : pool et parties de l’équipe. Choisis le poste à préparer, ajoute éventuellement un champion adverse et filtre les parties par catégorie ou patch.",
      "Compare la maîtrise déclarée et les parties sources. Choisir ajoute le champion au brouillon ; enregistre la composition pour partager le choix avec l’équipe. Tu peux enregistrer une composition incomplète et la compléter plus tard.",
      "Décris le plan de jeu. Approfondir : style de jeu et réponses adverses propose des champions adverses à surveiller ; duplique une composition pour préparer une variante."
    ],
    "suggestions": [
      "Comment utiliser l’aide au choix des champions ?",
      "Comment sont classés les choix de champions ?",
      "Pourquoi mon champion n’apparaît pas dans les choix disponibles ?"
    ],
    "faq": [
      {
        "question": "Comment utiliser l’aide au choix des champions ?",
        "triggers": [
          "aide au choix",
          "préparer nos choix de champions",
          "choisir un champion dans la composition"
        ],
        "answer": "Dans Draft → Compositions, ouvre Aide au choix : pool et parties de l’équipe sous les cinq postes. Choisis le poste à préparer, puis éventuellement un champion adverse. Tu peux filtrer les parties par catégorie et patch. Pour changer de joueur, utilise le poste correspondant dans la composition. Consulte les parties sources, puis clique sur Choisir. Le choix modifie le brouillon : enregistre la composition pour le partager avec l’équipe."
      },
      {
        "question": "Comment sont classés les choix de champions ?",
        "triggers": [
          "classés les choix",
          "classées les suggestions",
          "classement des champions",
          "ordre des suggestions",
          "taux de victoire classe",
          "meilleur counter"
        ],
        "answer": "L’aide classe les champions du pool manuel du joueur d’abord par maîtrise déclarée, puis par nombre de parties de ce joueur au résultat connu dans l’équipe. Le taux de victoire ne détermine pas l’ordre. Les résultats concernent les parties entières ; ils ne prouvent ni une victoire en lane ni un counter garanti. Consulte les parties sources et le nombre de résultats connus avant de choisir."
      },
      {
        "question": "Pourquoi mon champion n’apparaît pas dans les choix disponibles ?",
        "triggers": [
          "champion n’apparaît pas",
          "champion absent",
          "champion manquant",
          "aucun choix disponible",
          "aucun champion disponible"
        ],
        "answer": "Vérifie le joueur et le poste sélectionnés : seuls les champions de son pool manuel dans cette équipe sont proposés. Les champions déjà pris à un autre poste et le champion adverse sont exclus. Ajoute le champion au pool du bon joueur si nécessaire ; si aucun joueur n’est présent à ce poste, ajoute d’abord son profil."
      },
      {
        "question": "Les statistiques Mobalytics sont-elles utilisées dans les suggestions ?",
        "triggers": [
          "mobalytics",
          "statistiques externes",
          "counters importés"
        ],
        "answer": "Après avoir choisi un champion adverse, le lien Mobalytics ouvre ses counters au poste sélectionné dans un nouvel onglet. Ces statistiques ne sont pas importées et ne modifient pas le classement NXT5. Vérifie le poste, le patch, le rang et le nombre de parties sur la source externe. Un champion absent de sa liste n’est pas un mauvais matchup démontré."
      }
    ]
  },
  {
    id: 'draft-room',
    title: 'Salle de draft en direct',
    path: '/draft/salle',
    actionLabel: 'Ouvrir la salle de draft',
    summary: "La salle de draft fait jouer une draft en direct contre le capitaine adverse, pour une partie ou une série de 1 à 5 parties, en Standard ou en Fearless. Les picks et bans enregistrés rejoignent Drafts & bans dans Analyses.",
    keywords: ['salle de draft', 'draft en direct', 'draft live', 'fearless', 'standard', 'capitaine adverse', 'lien adverse', 'lien spectateur', 'spectateur', 'série', 'chrono', 'temps de réflexion', 'prêt', 'voix des champions', 'corriger la draft', 'salles récentes', 'supprimer la salle', 'premier choix'],
    steps: [
      "Dans Draft & Pool, ouvre Salle de draft. Le propriétaire ou le staff indique l’adversaire (facultatif), Notre côté, Premier choix, le nombre de parties (1 à 5), le temps de réflexion par tour (Libre, 30 s ou 60 s) et le format Standard ou Fearless, puis choisit Créer la salle.",
      "Copie le lien adverse pour le capitaine de l’autre équipe et, si besoin, le lien spectateur. Ces liens s’ouvrent sans compte NXT5.",
      "Chaque capitaine confirme que son équipe est prête avant le premier ban. Avec un chrono, le temps démarre quand l’adversaire est prêt ; chaque choix doit être confirmé et un ban peut être passé.",
      "À la fin, Analyser la draft ouvre Drafts & bans et Associer à la partie relie la draft à une partie importée. Dans une série, Lancer la partie suivante permet de choisir de nouveau les côtés."
    ],
    suggestions: ['Comment inviter le capitaine adverse dans la salle de draft ?', 'Quelle différence entre Standard et Fearless ?', 'Comment corriger ou supprimer une salle de draft ?'],
    faq: [
      {
        question: 'Comment inviter le capitaine adverse dans la salle de draft ?',
        triggers: ['inviter le capitaine adverse', 'lien adverse', 'lien spectateur', 'capitaine adverse', 'sans compte salle de draft'],
        answer: "Après Créer la salle, utilise Copier le lien adverse et envoie-le uniquement au capitaine de l’autre équipe : toute personne qui ouvre ce lien joue pour le camp adverse. Copier le lien spectateur permet de suivre la draft sans jouer. Ces liens s’ouvrent sans compte NXT5. Les deux capitaines confirment ensuite que leur équipe est prête avant le premier ban."
      },
      {
        question: 'Quelle différence entre Standard et Fearless ?',
        triggers: ['fearless', 'format de draft', 'draft standard', 'champions bloqués'],
        answer: "En Standard, tous les champions reviennent à chaque partie de la série. En Fearless, un champion joué est bloqué pour les deux camps jusqu’à la fin de la série ; la salle affiche les champions bloqués. Le format, le nombre de parties et le temps de réflexion se choisissent à la création de la salle."
      },
      {
        question: 'Comment corriger ou supprimer une salle de draft ?',
        triggers: ['corriger la draft', 'supprimer la salle', 'salles récentes', 'erreur de pick', 'modifier la draft'],
        answer: "Une fois la partie terminée, le propriétaire ou le staff choisit Corriger la draft, sélectionne un emplacement puis un champion et enregistre la correction ; en Fearless, un champion déjà joué dans la série est refusé. Dans Salles récentes, Supprimer la salle retire toute la série et ses picks et bans des analyses. Cette suppression est définitive."
      }
    ]
  },
  {
    id: 'planning',
    title: 'Planning et disponibilités',
    path: '/planning',
    actionLabel: 'Ouvrir le Planning',
    summary: "Le planning rassemble les disponibilités, les séances et les précisions de la semaine. Les précisions enregistrées sont visibles par toute l’équipe.",
    keywords: ['planning', 'disponibilité', 'dispo', 'semaine', 'scrim', 'match', 'session', 'événement', 'horaire', 'staff', 'précisions', 'note planning', 'retard', "séance", "entraînement", "débrief"],
    steps: [
      "Choisis la semaine à préparer.",
      "Renseigne les disponibilités et, si besoin, une précision pour cette semaine (500 caractères maximum).",
      "Ajoute les séances d’équipe avec leur type et leur horaire.",
      "Vérifie les disponibilités avant de confirmer une séance."
    ],
    suggestions: [
      "Comment renseigner une disponibilité ?",
      "Qui peut ajouter une séance ?",
      "Qui voit mes précisions de planning ?"
    ],
    faq: [{
      question: 'Qui voit mes précisions de planning ?',
      triggers: ['précisions de planning', 'note planning', 'notes de planning', 'note visible', 'retard'],
      answer: "Les précisions enregistrées sont visibles par toute l’équipe pour la semaine affichée, avec une limite de 500 caractères. Le staff partage une note commune. Actualiser les précisions recharge les notes enregistrées ; si la sauvegarde échoue, utilise Réessayer l’enregistrement."
    }]
  },
  {
    id: 'scrims',
    title: 'Scrims entre équipes NXT5',
    path: '/scrims',
    actionLabel: 'Ouvrir les Scrims',
    summary: "Scrims sépare Trouver un adversaire et Mes scrims. Le staff publie un créneau avec un format de 1 à 5 parties, BO3 ou BO5 ; après confirmation, la séance apparaît dans le planning des deux équipes.",
    keywords: ['scrims', 'scrim', 'adversaire', 'proposition', 'créneau', 'niveau', 'équipe adverse', 'trouver une équipe', 'confirmer un scrim', 'répondre à une proposition', 'trouver un adversaire', 'mes scrims', 'format', 'bo3', 'bo5'],
    steps: [
      "Dans Mes scrims, le staff publie une proposition : date, format (1 à 5 parties, BO3 ou BO5), niveaux minimum et maximum, précision facultative. Le formulaire ne demande plus de durée.",
      "Dans Trouver un adversaire, parcours les propositions des autres équipes et réponds avec un message.",
      "Dans Mes scrims, confirme une réponse reçue : les autres sont refusées et la séance apparaît dans le planning des deux équipes.",
      "Avec une diffusion Discord active et un salon planning, le bot annonce le scrim confirmé."
    ],
    suggestions: [
      "Comment proposer un scrim à une autre équipe ?",
      "Qui peut confirmer un scrim ?",
      "Où apparaît un scrim confirmé ?"
    ],
    faq: [
      {
        question: 'Qui peut confirmer un scrim ?',
        triggers: ['confirmer un scrim', 'qui confirme', 'accepter un scrim', 'publier un scrim', 'proposer un scrim'],
        answer: "Seul le staff de l’équipe (propriétaire, capitaine, coach, assistant, analyste, manager, board) publie une proposition, répond à celles des autres équipes et confirme une réponse. Les autres membres consultent les propositions."
      },
      {
        question: 'Où apparaît un scrim confirmé ?',
        triggers: ['scrim confirmé', 'où apparaît', 'planning scrim', 'séance scrim'],
        answer: "La confirmation crée une séance de type scrim dans le planning des deux équipes, visible dans Planning et dans /nxt planning. Si la diffusion Discord est active avec un salon planning, le bot l’annonce dans ce salon lors de son prochain passage."
      },
      {
        question: 'Quels formats et onglets sont disponibles pour les scrims ?',
        triggers: ['format scrim', 'formats scrims', 'bo3', 'bo5', 'trouver un adversaire', 'mes scrims', 'durée scrim'],
        answer: 'Trouver un adversaire affiche les propositions des autres équipes. Mes scrims regroupe les propositions de ton équipe, ses réponses envoyées et les scrims confirmés. À la publication, choisis 1 à 5 parties, BO3 ou BO5 ; la durée ne se saisit plus. La séance confirmée garde deux heures par défaut dans le planning.'
      }
    ]
  },
  {
    id: 'nexus-rising',
    title: 'Nexus Rising',
    path: '/nexus-rising',
    actionLabel: 'Ouvrir Nexus Rising',
    summary: 'Nexus Rising est le portail de la ligue lié aux comptes et équipes NXT5. Pendant la préouverture, les visiteurs et les comptes non administrateurs voient Coming soon ; les inscriptions et les rencontres sont réservées à l’administration autorisée.',
    keywords: ['nexus rising', 'ligue', 'tournoi', 'saison', 'inscription', 'classement', 'playoffs', 'coming soon', 'code de rencontre', 'importer nexus', 'départage'],
    steps: [
      'Ouvre Nexus Rising depuis le menu NXT5 : la page reste dans le même onglet.',
      'Pendant la préouverture, consulte Coming soon. Le portail et les inscriptions ne sont accessibles qu’à l’administration autorisée.',
      'Le portail utilise les équipes NXT5 existantes ; les résultats ne comptent qu’après validation des contributions par le staff.',
      'Pour une rencontre autorisée, le staff donne un code de liaison Nexus à un capitaine du roster ; ce code ne crée pas de lobby League of Legends.'
    ],
    suggestions: ['Pourquoi Nexus Rising affiche Coming soon ?', 'Puis-je inscrire mon équipe à Nexus Rising ?', 'Comment sont validés les résultats Nexus Rising ?'],
    faq: [
      {
        question: 'Pourquoi Nexus Rising affiche Coming soon ?',
        triggers: ['nexus coming soon', 'nexus inaccessible', 'portail nexus fermé', 'préouverture nexus'],
        answer: 'Nexus Rising est en préouverture. Les visiteurs et les comptes non administrateurs voient Coming soon sur /nexus-rising. Seule l’administration NXT5 autorisée voit le portail de préparation ; se connecter avec un compte ordinaire ne débloque pas les inscriptions.'
      },
      {
        question: 'Puis-je inscrire mon équipe à Nexus Rising ?',
        triggers: ['inscrire mon équipe à nexus', 'inscription nexus rising', 'rejoindre la ligue', 'saison nexus'],
        answer: 'Pas pendant la préouverture actuelle : l’inscription est réservée à l’administration autorisée. Pour l’ouverture future, le portail réutilise une équipe NXT5 existante ; le propriétaire, un capitaine ou un manager pourra demander son inscription, puis le staff vérifiera l’effectif et l’éligibilité.'
      },
      {
        question: 'Comment sont validés les résultats Nexus Rising ?',
        triggers: ['résultats nexus', 'code de rencontre', 'importer nexus', 'game acceptée', 'classement nexus'],
        answer: 'Le staff prépare la rencontre et donne un code personnel à usage unique à un capitaine autorisé. Le capitaine lie NXT5 Importer à la rencontre et active la collecte avant la fin de la partie. Le staff examine ensuite les contributions : seule une partie acceptée compte pour le score du BO, le classement et le tableau. La réception seule ne valide aucun résultat.'
      },
      {
        question: 'Comment départager les équipes à égalité dans Nexus Rising ?',
        triggers: ['départage nexus', 'égalité nexus', 'tie breaker nexus', 'seeds nexus'],
        answer: 'Le départage à égalité de points est choisi explicitement pour chaque saison. Il peut utiliser la confrontation directe et la différence de parties dans l’ordre défini par le staff. Une égalité restante ne qualifie personne automatiquement : le staff documente sa décision avant d’attribuer un seed concerné.'
      }
    ]
  },
  {
    id: 'player-profile',
    title: "Profil et suivi du joueur",
    path: '/mon-profil',
    actionLabel: "Ouvrir Mon profil",
    summary: "Mon profil réunit Synthèse, Champions joués, Champion pool, Historique et Suivi. La carte et le Wrapped s’affichent en tête de Synthèse. Les notes et carnets restent soumis aux droits d’accès.",
    keywords: ['profil', 'mon profil', 'joueur', 'historique', 'coaching', 'objectif', 'champions', 'matchups', 'carnet', 'dégâts moyens', 'dégâts champions', 'progression', 'notes', "suivi", "duel"],
    steps: [
      "Vérifie que ton compte est lié au bon joueur dans Gestion de l’équipe.",
      "Commence par la synthèse pour repérer le point à travailler.",
      "Dans Champions joués, ouvre un champion puis Statistiques ou Matchups pour examiner les résultats, les dégâts et les carnets. Champion pool reprend les champions préparés dans Draft.",
      "Dans Historique, retrouve les parties liées pour vérifier une observation (Parties par page règle l’affichage), puis ouvre Suivi pour les objectifs et les notes."
    ],
    suggestions: [
      "Pourquoi mon profil est vide ?",
      "Où voir mon historique ?",
      "Comment suivre un objectif ?"
    ],
    faq: [
      {
        "question": "Pourquoi mon profil est vide ?",
        "triggers": [
          "profil vide",
          "pas de stats profil",
          "aucune game profil",
          "historique vide",
          "aucune partie profil"
        ],
        "answer": "Vérifie d’abord que ton compte NXT5 est lié au bon joueur dans Gestion de l’équipe. Contrôle ensuite les joueurs associés aux parties importées : une partie attribuée à un profil en double ou à aucun joueur ne peut pas alimenter correctement ton profil."
      },
      {
        question: 'Où lire les dégâts moyens aux champions ?',
        triggers: ['dégâts moyens', 'dégâts aux champions', 'dégâts champions'],
        answer: "Dans Mon profil → Champions joués, sélectionne un champion puis Statistiques. Dégâts moyens aux champions utilise les parties où la donnée est renseignée ; « — » signifie indisponible. Ouvre une partie pour comparer les joueurs : les écarts de dégâts sont mesurés en fin de partie."
      },
      {
        question: 'Comment enregistrer un carnet de matchup ?',
        triggers: ['carnet de matchup', 'enregistrer le carnet', 'plan de départ', 'préparer le carnet'],
        answer: "Dans Mon profil → Champions joués, ouvre un champion puis Matchups. Préparer le carnet ou Modifier le carnet permet de renseigner le plan de départ et les essais selon tes droits. Le brouillon est conservé pendant la navigation, mais clique sur Enregistrer le carnet pour sauvegarder les changements."
      }
    ]
  },
  {
    id: 'player-showcase',
    title: 'Carte joueur et Wrapped',
    path: '/mon-profil/carte',
    actionLabel: 'Ouvrir la carte dans Synthèse',
    summary: "En tête de Synthèse, la carte joueur recto/verso et le Wrapped en cinq chapitres résument les parties reliées au joueur dans la catégorie sélectionnée.",
    keywords: ['carte', 'carte joueur', 'wrapped', 'ma fiche', 'poster', 'exporter', 'export png', 'png', 'recto', 'verso', 'chapitre'],
    steps: [
      "Dans Mon profil, choisis le joueur et la catégorie : la carte et les chapitres du Wrapped apparaissent en tête de Synthèse.",
      "Sur La carte, utilise Voir le verso ou Voir le recto pour changer de face.",
      "Choisis un chapitre du Wrapped, puis avance avec les boutons, les flèches du clavier ou un glissement sur le visuel.",
      "Télécharge le visuel affiché en PNG. Données et méthode de cette édition précise les parties et valeurs utilisées."
    ],
    suggestions: ['Comment exporter ma carte en PNG ?', 'Pourquoi ma carte est vide ?', 'Comment parcourir le Wrapped ?'],
    faq: [{
      question: 'Pourquoi ma carte est vide ?',
      triggers: ['carte vide', 'ma carte est vide', 'wrapped vide', 'aucune carte'],
      answer: "La carte et le Wrapped nécessitent au moins une partie reliée au joueur dans la sélection. Change la catégorie ou importe une partie, puis vérifie que le bon profil joueur lui est associé."
    }]
  },
  {
    id: 'discord',
    title: 'Compte et bot Discord',
    path: '/bot-discord',
    actionLabel: 'Ouvrir Bot Discord',
    summary: "Bot Discord regroupe la liaison de ton compte, la connexion du serveur, le salon des commandes de chaque équipe et les publications. Sur Discord, cinq commandes suffisent : /nxt help, /nxt lier, /nxt profil, /nxt voir et /nxt connecter.",
    keywords: ['discord', 'bot', 'lier', 'liaison', 'serveur', 'salon', 'salon des commandes', 'publication', 'diffusion', 'nxt', 'nxt voir', 'nxt profil', 'commande discord', 'rôle discord'],
    steps: [
      "Pour ton compte, lance /nxt lier et ouvre le lien personnel. Confirme ton compte sur NXT5, puis Vérifier la liaison et Confirmer la liaison dans Discord, après avoir contrôlé le nom d’utilisateur affiché.",
      "Le propriétaire ou un capitaine crée un code dans Bot Discord, puis lance /nxt connecter code:<code> avec le même compte lié. Il choisit ensuite le salon des commandes de l’équipe et, séparément, les salons de publication.",
      "Dans le salon des commandes, /nxt voir affiche la dernière partie, le bilan, les statistiques, le planning, les objectifs, les débriefs ou les compositions. Le salon détermine l’équipe.",
      "Envoie l’exemple fictif avec Tester et activer, vérifie sa réception, puis active la diffusion. Les anciennes parties ne sont pas republiées à l’installation."
    ],
    suggestions: ['Comment lier mon compte Discord ?', 'Comment consulter les données de l’équipe sur Discord ?', 'Pourquoi le bot refuse ma commande ?'],
    faq: [
      {
        question: 'Comment lier mon compte Discord ?',
        triggers: ['lier mon compte discord', 'compte discord', 'nxt lier'],
        answer: "Dans Discord, lance /nxt lier et ouvre ton lien personnel, valable 10 minutes. Ton adresse e-mail NXT5 doit être vérifiée. Confirme ton compte sur NXT5, puis reviens dans Discord : Vérifier la liaison affiche ton nom d’utilisateur et ton identifiant Discord. Clique sur Confirmer la liaison seulement s’il s’agit bien de tes comptes, et ne confirme jamais un lien qu’une autre personne t’a envoyé. Un e-mail te prévient ensuite ; Délier mon compte, dans Bot Discord, révoque cette liaison. /nxt help reste accessible sans compte lié."
      },
      {
        question: 'Comment consulter les données de l’équipe sur Discord ?',
        triggers: ['nxt voir', 'consulter sur discord', 'données sur discord', 'salon des commandes', 'utiliser le bot'],
        answer: "Dans le salon des commandes de ton équipe, lance /nxt voir et choisis un sujet : derniere, bilan, stats, planning, objectifs, reviews ou draft. Le salon détermine l’équipe ; le bot vérifie ton compte lié, ton appartenance à l’équipe et, si l’équipe en exige, ton rôle Discord. La dernière partie, le bilan et les statistiques sont publiés dans le salon, une fois par sujet toutes les 30 secondes au plus ; les autres sujets restent visibles par toi seul."
      },
      {
        question: 'Pourquoi le bot refuse ma commande ?',
        triggers: ['commande refusée', 'bot refuse', 'accès refusé discord', 'refus discord', 'mauvais salon'],
        answer: "Vérifie avec /nxt profil que ton compte est lié, que tu écris dans le salon des commandes de ton équipe et que ton compte NXT5 est membre de cette équipe. Si l’équipe a choisi des rôles dans Accès aux commandes, il faut aussi posséder l’un d’eux : même un administrateur Discord ne contourne pas cette règle. Une commande lancée dans un autre salon est refusée sans rien publier."
      },
      {
        question: 'Que partagent les publications Discord ?',
        triggers: ['publications discord', 'notes privées discord', 'partage discord', 'publier sur discord'],
        answer: "Depuis une partie, utilise Exporter sur Discord si tes droits le permettent. Choisis le salon, prépare l’aperçu, puis confirme la publication. Le résultat, les statistiques et le visuel sont partagés ; les notes privées du staff ne sont pas incluses. Le message est lisible par les membres du salon ; ouvrir la partie dans NXT5 exige toujours les droits de l’équipe."
      }
    ]
  },
  {
    id: 'permissions-and-account',
    title: "Accès et paramètres du compte",
    path: '/parametres',
    actionLabel: 'Ouvrir les paramètres',
    summary: "Ton rôle dans l’équipe détermine les actions disponibles. Paramètres gère ton pseudo, ton e-mail, ta sécurité, tes connexions associées et tes e-mails NXT5 ; Gestion de l’équipe organise les joueurs et leurs accès.",
    keywords: ['permission', 'droits', 'accès', 'capitaine', 'coach', 'manager', 'analyste', 'joueur', 'compte', 'email', 'e-mail', 'mot de passe', 'sécurité', 'paramètres', 'connexions associées', 'google', 'rester connecté', 'session'],
    steps: [
      "Vérifie ton rôle dans l’équipe active.",
      "Ouvre Paramètres pour ton pseudo, ton e-mail, ton mot de passe, tes connexions associées et tes e-mails NXT5.",
      "Ouvre Gestion de l’équipe pour les profils joueurs et leurs accès.",
      "Si une action reste bloquée, demande au capitaine ou à un membre du staff autorisé."
    ],
    suggestions: ['Comment changer mon adresse e-mail ?', 'Comment associer Google ou Discord à mon compte ?', 'Pourquoi un bouton est bloqué ?'],
    faq: [
      {
        question: 'Comment changer mon adresse e-mail ?',
        triggers: ['changer mon e-mail', 'changer mon email', 'modifier mon e-mail', 'nouvelle adresse', 'changement d’adresse'],
        answer: "Dans Paramètres → Pseudo et e-mail, saisis la nouvelle adresse et ton mot de passe actuel. Un lien est envoyé à la nouvelle adresse : ouvre-le dans ce navigateur, connecté à ton compte, sous 24 heures. Ton adresse actuelle reste active jusque-là, et Annuler le changement abandonne la demande. Si ton compte n’a pas encore de mot de passe NXT5, crée-le d’abord depuis Sécurité du compte."
      },
      {
        question: 'Comment associer Google ou Discord à mon compte ?',
        triggers: ['connexions associées', 'associer google', 'connexion google', 'connexion avec discord', 'dissocier', 'autre méthode de connexion'],
        answer: "Connecte-toi d’abord à ton compte NXT5 existant, puis ouvre Paramètres → Connexions associées et choisis Associer pour un service disponible ; les services non activés sont indiqués comme indisponibles. Dissocier un service ou modifier ton e-mail demande un mot de passe NXT5 : sans mot de passe, Sécurité du compte permet de recevoir un lien pour en créer un. Cette connexion au site ne lie pas le bot Discord, qui utilise /nxt lier."
      },
      {
        question: 'Que change l’option Rester connecté ?',
        triggers: ['rester connecté', 'reste connecté', 'déconnecté', 'durée de session'],
        answer: "Avec Rester connecté, ta session dure 30 jours sur cet appareil. Sans cette option, elle se termine à la fermeture du navigateur et au plus tard après 12 heures. Après un changement d’e-mail confirmé, les autres sessions sont déconnectées."
      }
    ]
  },
  {
    id: 'support',
    title: 'Soutenir NXT5',
    path: '/soutenir',
    actionLabel: 'Ouvrir Soutenir NXT5',
    summary: "Soutenir NXT5 présente un soutien facultatif au développement. Le soutien ne modifie aucun accès et ne débloque aucune fonction.",
    keywords: ['soutenir', 'soutien', 'ko-fi', 'kofi', 'don', 'faire un don', 'contribution', 'financer'],
    steps: [
      "Ouvre Soutenir NXT5 depuis l’accueil ou le pied de page.",
      "Lorsque les contributions sont ouvertes, Soutenir le projet ouvre Ko-fi dans un nouvel onglet ; le montant, la fréquence et la confirmation se gèrent sur cette plateforme."
    ],
    suggestions: ['Comment soutenir NXT5 ?'],
    faq: [
      {
        question: 'Comment soutenir NXT5 ?',
        triggers: ['soutenir nxt5', 'ko-fi', 'kofi', 'faire un don', 'soutien financier'],
        answer: "La page Soutenir NXT5 présente un soutien facultatif. Lorsque les contributions sont ouvertes, Soutenir le projet ouvre Ko-fi dans un nouvel onglet pour choisir un montant ponctuel ou mensuel. NXT5 ne collecte aucune donnée de paiement, et le soutien ne modifie aucun accès ni aucune fonction."
      }
    ]
  },
  {
    id: 'account-deletion',
    title: 'Supprimer mon compte',
    path: '/parametres',
    actionLabel: 'Ouvrir les paramètres',
    summary: "La section « Supprimer mon compte », en bas de Paramètres, supprime définitivement ton compte après deux confirmations. Une équipe qui compte d’autres membres est transférée au membre que tu choisis, jamais supprimée.",
    keywords: ['supprimer mon compte', 'suppression du compte', 'supprimer compte', 'effacer mon compte', 'fermer mon compte', 'désinscription', 'rgpd', 'effacement', 'données personnelles'],
    steps: [
      "Ouvre Paramètres, puis la section « Supprimer mon compte » en bas de page.",
      "Lis les conséquences et choisis un nouveau propriétaire pour chaque équipe qui compte d’autres membres.",
      "Saisis SUPPRIMER puis ton mot de passe actuel. Sans mot de passe NXT5, reconnecte-toi avec un service associé.",
      "Conserve la référence du reçu affiché. Les parties partagées de l’équipe restent disponibles sans ton nom d’auteur."
    ],
    suggestions: ['Que devient mon équipe ?', 'Quelles données sont conservées ?', 'Comment sécuriser mon compte ?']
  },
  {
    id: 'troubleshooting',
    title: 'Résoudre un problème courant',
    path: '/parametres',
    actionLabel: 'Ouvrir les paramètres',
    summary: "Un problème peut venir du fichier importé, d’événements absents, d’un joueur mal associé, des droits d’accès ou d’une ancienne version chargée dans le navigateur.",
    keywords: ['problème', 'erreur', 'bloqué', 'ne marche pas', 'cassé', 'figé', 'chargement', 'timeline', 'image', 'permission', 'cache', 'dépannage', "chronologie", "partie"],
    steps: [
      "Recharge la page une fois.",
      "Vérifie l’équipe active, le joueur concerné et ton rôle.",
      "Pour un import, prépare à nouveau le fichier avec une version récente de NXT5 Importer.",
      "Si le problème persiste, note la page, l’action et le message affiché."
    ],
    suggestions: [
      "Pourquoi la page reste en chargement ?",
      "Pourquoi la chronologie est-elle incomplète ?",
      "Pourquoi un bouton est-il désactivé ?"
    ],
    faq: [
      {
        "question": "Pourquoi la chronologie est-elle incomplète ?",
        "triggers": [
          "timeline incomplète",
          "timeline absente",
          "objectifs manquants",
          "pas de timeline",
          "chronologie incomplète",
          "chronologie absente"
        ],
        "answer": "NXT5 n’invente pas les événements absents du fichier. Prépare à nouveau le fichier avec une version récente de NXT5 Importer. Si Riot ne fournit toujours pas la chronologie complète, les statistiques finales restent disponibles mais certains événements et horaires ne peuvent pas être affichés."
      },
      {
        "question": "Pourquoi le site reste-t-il en chargement ?",
        "triggers": [
          "site figé",
          "chargement infini",
          "synchronisation en cours",
          "reste bloqué"
        ],
        "answer": "Recharge la page, puis vérifie ta connexion. Si une erreur apparaît, utilise Réessayer. Si le problème persiste, conserve le message affiché pour le transmettre avec la page concernée."
      },
      {
        question: 'Le site est lent sur mon appareil, que faire ?',
        triggers: ['site lent', 'ralentit', 'mode performance', 'effets visuels', 'saccade', 'manque de fluidité'],
        answer: "Dans Paramètres → Affichage sur cet appareil, choisis Mode performance pour réduire les effets visuels. Ce réglage ne concerne que ce navigateur ; Rendu complet rétablit les effets."
      }
    ]
  }
];

const STOP_WORDS = new Set([
  'a', 'au', 'aux', 'avec', 'ce', 'ces', 'comment', 'dans', 'de', 'des', 'du', 'elle', 'en', 'est', 'et', 'faire', 'il',
  'je', 'la', 'le', 'les', 'ma', 'mes', 'mon', 'ne', 'ou', 'où', 'par', 'pas', 'pour', 'que', 'qui', 'se', 'sur', 'un', 'une',
  'how', 'why', 'what', 'where', 'who', 'do', 'does', 'the', 'to', 'my', 'is', 'are', 'can', 'of', 'in', 'and', 'with',
  'como', 'por', 'porque', 'donde', 'quien', 'mi', 'mis', 'el', 'los', 'las', 'del', 'una', 'con', 'para', 'esta', 'estan'
]);

export function getAssistantKnowledge(language: AssistantLanguage = 'fr'): AssistantKnowledgeEntry[] {
  const translations = ASSISTANT_TRANSLATIONS[normalizeAssistantLanguage(language)];
  return translations ? ASSISTANT_KNOWLEDGE.map((entry) => ({ ...entry, ...translations[entry.id] })) : ASSISTANT_KNOWLEDGE;
}

const KNOWLEDGE_IDS = new Set(ASSISTANT_KNOWLEDGE.map(({ id }) => id));

/** Only a documented topic may influence the current-page context. */
export function normalizeAssistantSection(value: unknown): string | null {
  if (value === 'player-champions') return 'player-profile';
  return typeof value === 'string' && KNOWLEDGE_IDS.has(value) ? value : null;
}

export function normalizeAssistantText(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#/\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(value: unknown): string[] {
  return [...new Set(normalizeAssistantText(value)
    .split(' ')
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token)))];
}

function routeMatches(entryPath: string, route: string): boolean {
  if (entryPath === route) return true;
  if (entryPath === '/tendances' && ['/tendances?rubrique=statistics', '/tendances?rubrique=playstyle'].includes(route)) return true;
  return entryPath === '/mon-profil' && route.startsWith('/mon-profil/');
}

function knownAssistantRoute(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const [pathname, search = ''] = value.trim().split('#')[0].split('?');
  const route = pathname.replace(/\/+$/, '');
  if (route === '/equipes') return '/mon-equipe';
  if (route === '/integration' || route === '/statistiques') return '/games';
  if (!ALLOWED_PATH_SET.has(route)) return null;
  // Preserve only documented public views, never private match/player/filter values.
  const params = new URLSearchParams(search);
  if (route === '/guide' && params.get('section') === 'imports-and-games') return '/guide?section=imports-and-games';
  if (route === '/tendances') {
    const panel = params.get('rubrique') === 'ai-objectives' ? 'playstyle' : params.get('rubrique');
    if (['draft', 'drafts', 'statistics', 'playstyle'].includes(panel || '')) return `${route}?rubrique=${panel}`;
  }
  if (route === '/games' && params.get('view') === 'teams') return '/games?view=teams';
  return route;
}

export function safeAssistantRoute(value: unknown): string {
  return knownAssistantRoute(value) || '/mon-equipe';
}

export function retrieveAssistantKnowledge(message: unknown, route: unknown, limit = 4, language: AssistantLanguage = 'fr', section: unknown = null): AssistantKnowledgeMatch[] {
  const helpSection = normalizeAssistantSection(section);
  const normalizedMessage = normalizeAssistantText(message);
  // With an explicit topic, generic help wording must not favour Getting started.
  const query = helpSection
    ? normalizeAssistantText(message).replace(/\b(aide|help|guide|ayuda|guia)\b/g, ' ')
    : normalizeAssistantText(message);
  const queryTokens = tokens(query);
  const safeRoute = safeAssistantRoute(route);
  const boundedLimit = Math.max(1, Math.min(6, Number(limit) || 4));

  return getAssistantKnowledge(language)
    .map((entry) => {
      const searchable = normalizeAssistantText([
        entry.title,
        entry.summary,
        entry.keywords.join(' '),
        entry.steps.join(' '),
        entry.suggestions.join(' '),
        ...(entry.faq || []).flatMap((item) => [item.question, item.triggers.join(' '), item.answer])
      ].join(' '));
      let score = helpSection ? entry.id === helpSection ? 18 : 0 : routeMatches(entry.path, safeRoute) ? 18 : 0;
      // A documented question is stronger evidence than a shared page or generic nouns.
      if (entry.faq?.some((faq) => normalizeAssistantText(faq.question) === normalizedMessage)) score += 100;
      for (const token of queryTokens) {
        if (searchable.includes(token)) score += token.length >= 6 ? 4 : 2;
        if (entry.keywords.some((keyword) => normalizeAssistantText(keyword).includes(token))) score += 3;
      }
      for (const keyword of entry.keywords) {
        const normalizedKeyword = normalizeAssistantText(keyword);
        if (normalizedKeyword.length >= 4 && query.includes(normalizedKeyword)) score += 10;
      }
      return { ...entry, score };
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, language))
    .slice(0, boundedLimit);
}

function bestFaq(message: unknown, matches: AssistantKnowledgeMatch[]): { faq: AssistantFaq; source: AssistantKnowledgeMatch; score: number } | null {
  const query = normalizeAssistantText(message);
  const queryTokens = tokens(query);
  let best: { faq: AssistantFaq; source: AssistantKnowledgeMatch; score: number } | null = null;
  for (const match of matches) {
    for (const faq of match.faq || []) {
      const question = normalizeAssistantText(faq.question);
      if (query === question) return { faq, source: match, score: 100 };
      const searchable = normalizeAssistantText([faq.question, faq.triggers.join(' ')].join(' '));
      let score = 0;
      let explicitTrigger = false;
      for (const trigger of faq.triggers) {
        if (query.includes(normalizeAssistantText(trigger))) {
          score += 14;
          explicitTrigger = true;
        }
      }
      for (const token of queryTokens) {
        if (searchable.includes(token)) score += token.length >= 6 ? 3 : 1;
      }
      if (!explicitTrigger) {
        const questionTokens = tokens(faq.question);
        const matchedQuery = queryTokens.filter(token => question.includes(token)).length;
        const matchedQuestion = questionTokens.filter(token => query.includes(token)).length;
        // Shared nouns alone (e.g. player/profile) do not establish the same question.
        if (matchedQuery / Math.max(1, queryTokens.length) < 0.6 || matchedQuestion / Math.max(1, questionTokens.length) < 0.6) continue;
      }
      if (!best || score > best.score) best = { faq, source: match, score };
    }
  }
  return best && best.score >= 5 ? best : null;
}

export function buildFallbackAssistantResponse(message: unknown, matches: AssistantKnowledgeMatch[], language: AssistantLanguage = 'fr') {
  const translations = ASSISTANT_TRANSLATIONS[language];
  const selected = matches.length ? matches.map((entry) => ({ ...entry, ...translations?.[entry.id] })) : retrieveAssistantKnowledge(message, '/mon-equipe', 3, language);
  const primary = selected[0] || getAssistantKnowledge(language)[0];
  const faq = bestFaq(message, selected);
  const sourcesByRelevance = faq ? [faq.source, ...selected.filter(entry => entry.id !== faq.source.id)] : selected;
  const genericHelp = /(?:utiliser cette page|prochaine étape|où trouver la fonctionnalité|aide.moi sur la section|use this page|next step|where can i find the feature|help me with the .+ section of the guide|usar esta página|siguiente paso|dónde encuentro la función|ayúdame con la sección)/i.test(String(message || ''));
  const details = !faq && genericHelp && primary.steps.length >= 4 ? primary.steps.slice(0, 4) : [];
  const answer = faq ? faq.faq.answer : details.length
    ? primary.summary
    : `${primary.summary}\n\n${primary.steps.slice(0, 4).map((step, index) => `${index + 1}. ${step}`).join('\n')}`;
  const suggestions = sourcesByRelevance.flatMap((entry) => entry.suggestions).filter((value, index, array) => array.indexOf(value) === index).slice(0, 3);
  const actions = sanitizeAssistantActions(sourcesByRelevance.slice(0, 2).map((entry) => ({ label: entry.actionLabel, path: entry.path })));
  const sources = sourcesByRelevance.slice(0, 3).map(({ id, title, path }) => ({ id, title, path }));
  return { answer, details, actions, suggestions, sources, fallback: true };
}

export function sanitizeAssistantActions(value: unknown): AssistantAction[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const actions: AssistantAction[] = [];
  for (const candidate of value) {
    const path = knownAssistantRoute(candidate?.path);
    const label = String(candidate?.label || '').trim().slice(0, 64);
    if (!label || !path || seen.has(path)) continue;
    seen.add(path);
    actions.push({ label, path });
    if (actions.length === 3) break;
  }
  return actions;
}

export function sanitizeAssistantSuggestions(value: unknown, fallback: string[] = []): string[] {
  const candidates = Array.isArray(value) ? value : fallback;
  return candidates
    .map((item) => String(item || '').trim().slice(0, 120))
    .filter((item, index, array) => item.length >= 4 && array.indexOf(item) === index)
    .slice(0, 3);
}

export function assistantSources(matches: AssistantKnowledgeMatch[]): AssistantSource[] {
  return matches.slice(0, 4).map(({ id, title, path }) => ({ id, title, path }));
}
