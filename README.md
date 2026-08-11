# CRM Immo

CRM immobilier complet : contacts et prospects, catalogue de biens et mandats,
pipeline de transactions, agenda, communication (modèles e-mail/SMS) et gestion
d'équipe multi-agents.

Le projet a deux parties :

- **`docs/`** — l'application (React) que vos agents utilisent dans le
  navigateur. Hébergée gratuitement via GitHub Pages.
- **`backend/`** — l'API en **Python** (FastAPI + base de données) qui stocke
  réellement les données et les partage entre tous les agents, quel que soit
  leur appareil. À héberger séparément (GitHub Pages ne fait que du statique,
  il ne peut pas exécuter de Python).

## 1. Déployer le backend Python (à faire en premier)

Le plus simple et gratuit pour démarrer : [Render.com](https://render.com).

1. Créez un compte Render, puis **New → Web Service**.
2. Connectez ce dépôt GitHub (`crm_immo`).
3. Render détecte le dossier `backend/` : indiquez-le comme "Root Directory"
   si demandé, ou utilisez le fichier `backend/render.yaml` fourni
   (New → Blueprint).
4. Dans **Environment**, ajoutez une variable `API_KEY` avec une valeur
   secrète de votre choix (ex. un mot de passe long aléatoire) — c'est la clé
   qui protège vos données de contacts.
5. Déployez. Render vous donne une URL du type
   `https://crm-immo-api.onrender.com`.

⚠️ Le plan gratuit de Render "s'endort" après 15 minutes d'inactivité (la
première requête après une pause met alors ~30 secondes à répondre — normal,
ce n'est pas un bug). Le plan gratuit utilise aussi un disque non persistant :
pour une vraie mise en production durable, ajoutez une base PostgreSQL
gratuite Render et définissez la variable `DATABASE_URL` en conséquence
(le code s'y adapte automatiquement, voir `backend/database.py`).

## 2. Déployer le site (frontend) avec GitHub Pages

1. Ouvrez `docs/index.html` et remplacez les deux lignes de configuration par
   vos propres valeurs :
   ```js
   window.CRM_API_URL = "https://crm-immo-api.onrender.com"; // l'URL de l'étape 1
   window.CRM_API_KEY = "la-meme-cle-que-API_KEY-cote-backend";
   ```
2. Sur GitHub, créez un dépôt public nommé `crm_immo`.
3. **Add file → Upload files**, glissez-déposez tout le contenu de ce dossier
   (en conservant la structure : `docs/`, `backend/`, `App.jsx`…).
4. **Settings → Pages** → Source : branche `main`, dossier **`/docs`** → Save.
5. Après 1-2 minutes, votre site est en ligne :
   ```
   https://jonass27.github.io/crm_immo/
   ```

## Comprendre la logique métier en Python

Le fichier `backend/matching.py` contient — en Python, commenté phrase par
phrase — les règles du CRM : rapprochement acquéreur/bien, calcul du chiffre
d'affaires signé, répartition du pipeline par étape. C'est le meilleur point
de départ si vous voulez lire ou modifier le fonctionnement du CRM sans
toucher à l'interface.

Vous pouvez tester ces règles indépendamment de l'application, directement
dans votre navigateur, via la documentation interactive générée automatiquement :

```
https://crm-immo-api.onrender.com/docs
```

## Développement local

**Backend :**
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
# API disponible sur http://127.0.0.1:8000, docs sur http://127.0.0.1:8000/docs
```

**Frontend :**
```bash
npm install
node -e "require('esbuild').build({entryPoints:['main.jsx'],bundle:true,minify:true,outfile:'docs/bundle.js',jsx:'automatic'})"
```
Puis ouvrez `docs/index.html` dans un navigateur (pensez à pointer
`CRM_API_URL` vers `http://127.0.0.1:8000` pour tester en local).

## Structure

```
App.jsx              composant principal, logique d'interface (React)
main.jsx             point d'entrée React
docs/                version compilée du site, servie par GitHub Pages
  index.html
  bundle.js
  manifest.json
backend/              API Python
  main.py             endpoints FastAPI (stockage + outils métier)
  models.py           modèle de base de données (SQLAlchemy)
  database.py         connexion à la base (SQLite par défaut, PostgreSQL possible)
  matching.py         règles métier du CRM, en Python commenté
  requirements.txt
  Procfile            commande de démarrage (Render/Heroku)
  render.yaml         modèle de déploiement Render en un clic
```

## Sécurité

Ce CRM contient des données personnelles de clients (téléphones, e-mails).
L'API est protégée par une clé simple (`API_KEY` / en-tête `X-API-Key`) : ne
partagez pas votre backend publiquement sans elle, et considérez à terme une
authentification par agent (compte + mot de passe) si l'équipe grandit.
