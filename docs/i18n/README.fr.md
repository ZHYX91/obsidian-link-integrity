# Link Integrity

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

Link Integrity vous aide à repérer les liens qui ne fonctionnent plus et les fichiers sans lien valide avec d’autres fichiers de votre coffre Obsidian. Il affiche les problèmes sans modifier les notes ni supprimer de fichiers.

## Prérequis et compatibilité

- Obsidian 1.12.7 ou version ultérieure.
- Compatible avec Obsidian sur ordinateur et mobile. Le plan de validation distingue les hôtes de bureau de l’émulateur Android ; les appareils Android physiques et iOS restent hors du périmètre de cette validation.
- Seul le Vault courant est vérifié. Les sites Web externes et ressources distantes ne le sont pas.

## Installation

Ouvrez **Paramètres → Modules complémentaires → Parcourir**, recherchez **Link Integrity** et installez-le. S’il n’apparaît pas dans le catalogue, téléchargez `link-integrity-<version>.zip` depuis la [dernière version GitHub](https://github.com/ZHYX91/obsidian-link-integrity/releases/latest).

Pour une installation manuelle, placez `main.js`, `manifest.json` et `styles.css` dans `Vault/.obsidian/plugins/link-integrity/`. Rechargez ensuite Obsidian et activez Link Integrity. Lors d’une mise à niveau, remplacez seulement ces trois fichiers et conservez `data.json`, sauf si vous souhaitez réinitialiser les paramètres.

## Utilisation

1. Activez Link Integrity dans les modules complémentaires.
2. Lancez **Ouvrir Link Integrity** dans la palette de commandes ou ouvrez le panneau latéral depuis le ruban.
3. Choisissez **Liens rompus** pour repérer les cibles manquantes, ou **Fichiers isolés** pour examiner les fichiers sans liens. Sélectionnez un résultat pour ouvrir sa source. Les filtres de fichiers isolés ne changent que la vue courante, pas vos valeurs par défaut enregistrées.

L’analyse au démarrage est désactivée par défaut. Ouvrir le panneau latéral ou vérifier la note active crée l’index si nécessaire. Si Obsidian restaure le panneau ouvert ou si les indices dans les notes sont activés, l’analyse peut commencer dès l’ouverture du coffre. Les paramètres généraux proposent aussi **Créer l’index** et **Reconstruire l’index**.

Activez **Signaler les liens cassés dans le texte** dans **Liens rompus** pour afficher les indications en lecture et en édition. Cette option est désactivée par défaut et ne change pas l’ouverture des liens. Lancez **Diagnostiquer les liens cassés de la note actuelle** dans la palette de commandes pour consulter les causes et rejoindre leur source. Les liens en cours de mise à jour ou sans position précise restent non marqués ; consultez la barre latérale.

### Lire les résultats

Exemple : si `A.md` contient un lien vers `[[B]]` et que `B.md` existe, `A.md` n’est pas isolé même sans lien entrant. S’il ne contient que `[[Missing]]` sans autre connexion valide, il reste isolé, mais cela ne signifie pas qu’il faut le supprimer.

Si `[[B#Plan]]` pointe vers une note `B.md` qui existe mais ne contient pas le titre `Plan`, les deux fichiers sont reliés. Le titre manquant est signalé séparément dans les liens rompus.

Pour repérer les notes vers lesquelles aucun autre fichier ne pointe, activez le filtre « Fichiers sans liens entrants » dans les réglages, puis sélectionnez-le dans la barre latérale. Il est désactivé par défaut. Marquez un modèle autonome comme « Isolation attendue » pour le retirer du décompte principal des fichiers isolés. Le fichier et les signalements de liens rompus sont conservés.

## Captures d’écran

Consultez les liens invalides et les fichiers isolés dans une barre latérale compacte :

![Barre latérale Link Integrity](../assets/link-integrity-overview-en.png)

![Fichiers isolés regroupés par dossier](../assets/link-integrity-isolated-en.png)

Gérez l’index, les règles d’exclusion, les types de fichiers et les règles d’isolation attendue dans les paramètres Obsidian :

![Paramètres de Link Integrity](../assets/link-integrity-settings-en.png)

## Fonctionnalités

- Signale en option les liens vers des fichiers, titres ou blocs manquants confirmés par un soulignement ondulé de couleur d’alerte.
- Repère les liens internes vers des fichiers, titres ou blocs manquants dans Markdown, les incorporations, le Frontmatter, Canvas et les références de fichiers explicites de Bases.
- Repère les fichiers qui n’ont aucune connexion entrante ou sortante valide avec un autre fichier existant du Vault. Les liens vers soi-même et les URL externes ne comptent pas comme connexions du Vault.
- Signale lorsqu’un fichier isolé contient aussi des liens sortants invalides, afin d’éviter de le prendre pour un fichier manifestement supprimable.
- Les notes périodiques, modèles, archives et fichiers similaires peuvent être marqués Isolation attendue. Cela change uniquement leur classement dans les résultats, pas leurs véritables liens.
- Filtre les fichiers isolés par fichiers Obsidian, formats d’image, audio, vidéo, PDF et extensions de pièces jointes configurées.
- Construit un index complet quand c’est nécessaire, puis le tient à jour automatiquement lorsque le Vault change.
- Ouvre chaque problème à sa source lorsqu’une navigation précise est disponible. L’analyse et l’indexation restent locales.

Les résultats dynamiques des requêtes Bases ne sont pas automatiquement considérés comme des liens. Si le fichier cible existe mais qu’un titre ou un bloc manque, les deux fichiers restent considérés comme reliés et l’élément manquant est signalé séparément.

## Paramètres

**Guide d’utilisation** et **Signaler un problème** se trouvent dans **Général → Aide et assistance**. Le guide s’ouvre dans la langue de l’interface.

- **Général** : langue, analyse au démarrage, vues par défaut et commandes de construction/reconstruction de l’index. La langue par défaut est **Suivre Obsidian**.
- **Liens rompus** : types de problèmes affichés et règles d’exclusion nommées avec aperçu des correspondances.
- **Fichiers isolés** : types de fichiers par défaut, vue facultative sans lien entrant, fichiers Isolation attendue, règles d’exclusion et règles d’isolation attendue.
- Les règles d’isolation attendue peuvent combiner type de fichier, dossier seul ou avec sous-dossiers, formats de date, motifs glob et expressions régulières avancées. Le préréglage des notes périodiques couvre jour, semaine, mois, trimestre et année.

**Attention aux règles d’exclusion avancées :** « Isolation attendue » et les règles qui masquent seulement des résultats ne changent pas les connexions entre fichiers. L’option avancée qui exclut les liens correspondants de l’analyse des connexions les retire du comptage ; des fichiers réellement reliés peuvent alors paraître isolés. Vérifiez l’aperçu des correspondances avant de l’activer.

Les paramètres et règles utilisateur sont stockés dans `data.json`. L’index de liens calculé reste en mémoire et est reconstruit après un redémarrage.

Dépliez une règle d’exclusion ou choisissez **Ajouter une règle d’exclusion**. Renseignez **Portée**, **Critère de correspondance** et **Valeur à rechercher**, puis choisissez **Aperçu**. Vérifiez les correspondances, les exemples et le nombre de fichiers et de connexions concernés avant de choisir **Enregistrer**. Les modifications restent dans le brouillon ; **Annuler** les abandonne. Toute modification de la règle ou de l’index exige un nouvel aperçu. Si l’index n’est pas à jour, créez-le d’abord dans **Général**. Une règle désactivée peut aussi être prévisualisée pour connaître les éléments concernés par son activation.

## Limitations

- Link Integrity ne supprime aucun fichier et ne réécrit aucun lien. Le texte incertain ou ambigu reste non marqué ; consultez le panneau latéral pour les autres diagnostics.
- Les URL externes sont volontairement hors périmètre et ne sont jamais interrogées sur le réseau.
- Les résultats dynamiques de Bases ne comptent pas comme connexions directes entre fichiers ; seules les références explicites comptent.
- Les règles d’isolation attendue modifient seulement le classement des fichiers déjà isolés. Elles ne masquent pas les liens invalides et ne suppriment pas les connexions réelles.

## Confidentialité et sécurité

L’indexation est locale. Link Integrity ne téléverse pas le Vault, ne demande pas de compte et ne change pas le texte. L’index dérivé reste en mémoire.

## Développement

[Documentation de développement](../README.md) · [Contribuer](../../CONTRIBUTING.md) · [Journal des modifications](../../CHANGELOG.md) · [Politique de sécurité](../../SECURITY.md)

Pour le développement, utilisez Node.js `24.19.0` et npm `11.17.0`. Installez les dépendances verrouillées avec `npm ci`.

## Assistance

- [Q&A](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/q-a): Questions d’utilisation et de configuration.
- [Ideas](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/ideas): Idées de fonctionnalités ou de flux de travail encore en discussion.
- [Show and tell](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/show-and-tell): Astuces, flux de travail et exemples.

Utilisez [GitHub Issues](https://github.com/ZHYX91/obsidian-link-integrity/issues/new/choose) pour les bogues reproductibles et les demandes concrètes. Ne publiez pas de chemins privés du Vault, de contenu de notes, d’exemples de diagnostic ni d’informations personnelles.

## Licence

[MIT](../../LICENSE) © ZhengYX
