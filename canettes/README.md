# Canettothèque

Application web, pensée pour le téléphone, pour cataloguer une collection de canettes Coca-Cola :

1. On photographie la canette (4 à 6 photos) ou on la **filme en la faisant tourner** : l'app extrait seule les images les plus nettes.
2. L'IA (Claude, avec la vision) remplit la fiche : collection (Marvel, Star Wars, Coupe du Monde, Euro…), série, **personnage et numéro dans la série**, pays, goût, sans sucre, format, année, code-barres…
3. Le collectionneur vérifie la fiche (les champs incertains sont en orange) et l'enregistre.
4. Si la canette ressemble à une canette déjà en collection, l'app la propose : un bouton « +1 exemplaire » évite les doublons.
5. La galerie permet de chercher et de filtrer (collection, série, pays, goût…), et le bouton **Excel** exporte toute la collection, avec un onglet « Séries » qui liste les **numéros manquants** de chaque série.

## Comparer les modèles d'IA (`/tester`)

Accessible avec le bouton 🧪 de la galerie. Pour chaque canette de test :
1. on envoie les photos, et tous les modèles cochés les analysent en même temps ;
2. une colonne **Référence** est pré-remplie par vote des modèles ; on la corrige pour qu'elle soit la bonne réponse, puis on valide ;
3. chaque case est verte (juste) ou rouge (faux), avec le coût et le temps de chaque modèle.

La page **Résultats** cumule les tests validés :
- exactitude par modèle (champs clés et tous les champs) ;
- coût par canette, et extrapolé à 5 000 canettes ;
- simulation des combinaisons « modèle de base → expert », où l'expert ne reprend que les fiches douteuses ;
- carte des champs où chaque modèle se trompe.

Modèles proposés (identifiants et prix dans `lib/models.ts`) : Claude Haiku / Sonnet / Opus 5.5, Gemini Flash-Lite / Flash, Qwen3-VL Flash / Plus, DeepSeek Flash (expérimental). Un modèle n'est utilisable que si la clé de son fournisseur est renseignée dans les Réglages :

| Fournisseur | Nom du réglage | Où obtenir la clé |
|---|---|---|
| Anthropic (Claude) | `ANTHROPIC_API_KEY` | console.anthropic.com |
| Google (Gemini) | `GEMINI_API_KEY` | aistudio.google.com/apikey |
| Alibaba (Qwen) | `DASHSCOPE_API_KEY` | Model Studio, région internationale |
| DeepSeek | `DEEPSEEK_API_KEY` | platform.deepseek.com |

Si un fournisseur répond « modèle inconnu », son identifiant a changé : corrige-le dans `lib/models.ts`, ou par la variable d'environnement indiquée (`GEMINI_FLASH_LITE_MODEL`, `QWEN_VL_PLUS_MODEL`…).

Une fois le choix fait, le réglage « Modèle utilisé pour la collection » s'applique à l'analyse des canettes.

## Lancer en local

Il faut Node.js 22 ou plus récent.

```bash
npm install
npm run dev                  # puis ouvrir http://localhost:3030
```

Ensuite, dans l'app : **⚙️ Réglages** (en haut de la galerie). On y colle les clés API, on choisit le modèle et on définit le mot de passe. Pas besoin de toucher à un fichier de configuration.

Les réglages sont stockés sur le serveur, dans `data/settings.json`, et ne partent jamais sur GitHub. Les clés ne sont jamais réaffichées en entier.

Pour tester l'interface sans clé API : `AI_MOCK=1 npm run dev`. L'analyse renvoie alors des fiches factices.

### Habillage déroulé

L'app reconstitue l'étiquette **à plat**, à partir des photos ou d'une vidéo. Tout se calcule dans le téléphone, sans IA ni frais.

**Avec des photos (le plus simple, sans matériel)** : 6 photos tout autour de la canette debout, en la tournant d'un sixième de tour entre chaque, toujours dans le même sens. L'habillage est fabriqué automatiquement pendant l'analyse ; les photos du dessus et du dessous sont ignorées. Avec 4 photos ça marche aussi, avec quelques raccords visibles.

**Avec une vidéo** où la canette fait un tour complet sur elle-même. Pour un bon résultat :
- la canette tourne **sur elle-même** sans se déplacer (un petit plateau tournant motorisé est idéal) ;
- le téléphone reste **immobile**, la canette remplit bien la hauteur de l'image ;
- un tour complet en 5 à 15 secondes (un peu plus d'un tour, ce n'est pas grave) ;
- lumière douce venant du côté, pour limiter les reflets sur l'alu.

Pour que toutes les canettes aient la même disposition, l'habillage est **calé sur le code-barres** (placé à gauche). Si le code-barres n'est pas trouvé, le bouton « Choisir le début » permet de toucher l'image à l'endroit où elle doit commencer.

Si la vidéo ne couvre pas un tour entier, l'app le signale. L'habillage se télécharge depuis la fiche.

### Tester sur téléphone

1. Le téléphone et l'ordinateur sont sur le **même Wi-Fi**.
2. Lancer **`npm run tel`** plutôt que `npm run dev` : en mode dev, la page reste inerte sur le téléphone (boutons sans effet). `npm run tel` prépare la version finale (une minute environ), puis la lance.
3. Le terminal affiche l'adresse de l'ordinateur ; sinon `ipconfig` (Windows) donne l'« Adresse IPv4 » de la carte Wi-Fi. Taper `http://<cette adresse>:3030` dans le navigateur du téléphone.
4. Si ça ne charge pas, c'est en général le pare-feu de l'ordinateur : autoriser Node.js sur les réseaux privés (Windows le demande au premier lancement).

Les boutons Photo et Vidéo ouvrent l'appareil photo du téléphone, même en `http://`. Seule la lecture automatique du code-barres demande une adresse en **HTTPS** : sans elle, le reste marche normalement.

## Variables d'environnement (facultatif)

Tout se règle depuis la page Réglages. Ces variables restent possibles, par exemple pour un déploiement Docker ; une valeur saisie dans la page prime sur la variable.

| Variable | Rôle |
|---|---|
| `ANTHROPIC_API_KEY` | Clé API Anthropic (console.anthropic.com), pour les modèles Claude |
| `MODELE_BASE` | Modèle utilisé pour analyser les canettes (identifiant de `lib/models.ts`, par défaut `claude-opus-5-5`) |
| `GEMINI_API_KEY`, `DASHSCOPE_API_KEY`, `DEEPSEEK_API_KEY` | Clés des autres fournisseurs, pour le comparatif |
| `APP_PASSWORD` | Mot de passe demandé par le navigateur ; à définir dès que l'app est en ligne |
| `DATA_DIR` | Dossier de la base SQLite et des photos (par défaut `./data`) |
| `PUBLIC_URL` | Adresse du site, pour mettre un lien vers chaque fiche dans l'export Excel |
| `AI_MOCK` | `1` pour remplacer l'IA par une réponse factice |

## Où sont les données

Tout est dans `DATA_DIR` :
- `collection.db` : la base SQLite (une ligne par canette, plus les tests du comparatif) ;
- `settings.json` : les réglages (clés API, mot de passe) ;
- `media/cans/<n°>/` : les photos (taille réduite à 1568 px, plus une miniature).

**Pour sauvegarder la collection, il suffit de copier ce dossier.** À faire régulièrement.

## Mise en ligne

L'app a besoin d'un **disque persistant** pour la base et les photos. Les hébergeurs « serverless » qui ne gardent pas les fichiers, comme Vercel, ne conviennent donc pas.
Ce qui convient : un petit VPS (Hetzner, OVH, Scaleway…) ou une plateforme avec volume persistant (Railway, Fly.io, Render), derrière HTTPS.

```bash
npm ci && npm run build
DATA_DIR=/chemin/vers/volume APP_PASSWORD=... ANTHROPIC_API_KEY=... npm start
```

Sur le téléphone, ouvrir le site puis faire « Ajouter à l'écran d'accueil » : l'app s'ouvre alors comme une vraie application.

## Coût de l'analyse

Ordre de grandeur pour une canette avec 6 photos : environ 13 000 jetons en entrée et 1 000 à 3 000 en sortie. Avec les tarifs publics actuels, cela donne à peu près :

| Modèle (`MODELE_BASE`) | Par canette | Pour 5 000 canettes |
|---|---|---|
| `claude-opus-5-5` (par défaut, le plus précis) | ~0,10 $ | ~500 $ |
| `claude-sonnet-5-5` | ~0,05 $ | ~250 $ |
| `claude-haiku-5-5` | ~0,005 $ | ~25 $ |

Ce sont des estimations. Le mieux est de mesurer sur 20 vraies canettes avec chaque modèle, puis de comparer la qualité des fiches.

## Structure du code

```
lib/schema.ts      la fiche d'une canette (champs extraits par l'IA + champs manuels)
lib/extract.ts     appel à Claude : photos → fiche (sorties structurées)
lib/db.ts          base SQLite, recherche, filtres, détection des doublons
lib/excel.ts       export Excel (onglets Collection et Séries)
components/        écrans : ajout (photo/vidéo), formulaire, galerie
app/api/           routes : analyse, canettes, photos, export
```

Tests : `npm test`.
