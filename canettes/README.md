# Canettothèque

Application web, pensée pour le téléphone, pour cataloguer une collection de canettes Coca-Cola :

1. On photographie la canette (4 à 6 photos) ou on la **filme en la faisant tourner** : l'app extrait seule les images les plus nettes.
2. L'IA (Claude, avec la vision) remplit la fiche : collection (Marvel, Star Wars, Coupe du Monde, Euro…), série, **personnage et numéro dans la série**, pays, goût, sans sucre, format, année, code-barres…
3. Le collectionneur vérifie la fiche (les champs incertains sont en orange) et l'enregistre.
4. Si la canette ressemble à une canette déjà en collection, l'app la propose : un bouton « +1 exemplaire » évite les doublons.
5. La galerie permet de chercher et de filtrer (collection, série, pays, goût…), et le bouton **Excel** exporte toute la collection, avec un onglet « Séries » qui liste les **numéros manquants** de chaque série.

## Lancer en local

Il faut Node.js 22 ou plus récent.

```bash
cd canettes
npm install
cp .env.example .env.local   # puis renseigner ANTHROPIC_API_KEY et APP_PASSWORD
npm run dev                  # http://localhost:3000
```

Pour tester l'interface sans clé API, mettre `AI_MOCK=1` : l'analyse renvoie alors une fiche factice.

Pour le tester depuis un téléphone sur le même Wi-Fi, ouvrir `http://<adresse-IP-de-l'ordinateur>:3000`.
Attention : la caméra et la lecture du code-barres ne marchent qu'en **HTTPS**, sauf sur `localhost`. Le plus simple est donc de mettre l'app en ligne (voir plus bas).

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `ANTHROPIC_API_KEY` | Clé API Anthropic (console.anthropic.com), obligatoire pour l'analyse |
| `CLAUDE_MODEL` | Modèle utilisé (par défaut `claude-opus-5-5`, voir « Coût » plus bas) |
| `APP_PASSWORD` | Mot de passe demandé par le navigateur ; à définir dès que l'app est en ligne |
| `DATA_DIR` | Dossier de la base SQLite et des photos (par défaut `./data`) |
| `PUBLIC_URL` | Adresse du site, pour mettre un lien vers chaque fiche dans l'export Excel |
| `AI_MOCK` | `1` pour remplacer l'IA par une réponse factice |

## Où sont les données

Tout est dans `DATA_DIR` :
- `collection.db` : la base SQLite (une ligne par canette) ;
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

| Modèle (`CLAUDE_MODEL`) | Par canette | Pour 5 000 canettes |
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
