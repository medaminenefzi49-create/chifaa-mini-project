# Guide d'installation et de lancement local — Projet CHIFAA (Spécial Débutant)

Ce guide explique **étape par étape** comment installer et lancer le projet **CHIFAA** sur votre ordinateur (Windows ou Mac), même si vous n'avez jamais fait de React Native ou de PostgreSQL auparavant.

---

## 1. Outils gratuits à installer (une seule fois)

1. **Node.js (version LTS)** : téléchargez et installez depuis https://nodejs.org (laissez les options par défaut).
2. **Docker Desktop** : téléchargez et installez depuis https://www.docker.com/products/docker-desktop/ puis **ouvrez Docker Desktop** (attendez que le voyant soit vert).
   * *Alternative sans Docker* : vous pouvez installer PostgreSQL 16 directement et exécuter `database/schema.sql`.
3. **VS Code** (recommandé pour ouvrir le projet) : https://code.visualstudio.com/
4. **Application Expo Go** (sur votre téléphone Android ou iPhone) : installez-la depuis le Play Store / App Store pour tester l'application sur votre vrai téléphone.

---

## 2. Démarrer la Base de Données PostgreSQL (Étape 1)

1. Décompressez le fichier `chifaa-mini-project.zip` sur votre Bureau.
2. Ouvrez le dossier `chifaa-mini-project` dans **VS Code**.
3. Ouvrez un terminal dans VS Code (`Terminal` → `New Terminal`) et tapez :

```bash
docker compose up -d
```

✅ **Vérification** : PostgreSQL démarre et crée automatiquement les **21 tables** de `database/schema.sql`.

---

## 3. Installer et lancer le Backend API + Back-office (Étape 2)

Dans le même terminal, tapez ces commandes une par une :

```bash
cd backend
cp .env.example .env
npm install
npm run seed
npm test
npm start
```

> **Note Windows (PowerShell)** : si `cp` ne marche pas, utilisez `copy .env.example .env`.

✅ **Vérification** :
- `npm run seed` réinitialise (TRUNCATE) les tables de démonstration puis remplit la base avec **200 utilisatrices fictives, 50 fiches, 30 services, 520 messages et 5 comptes staff**.
- **Attention : ne relancez pas `npm run seed` sur une base qui contient des données à conserver** : le script efface les données de démonstration existantes avant de les recréer.
- `npm test` lance les tests unitaires (chiffrement, détresse, RBAC).
- `npm start` démarre le serveur sur `http://localhost:4000`.
- **Ouvrez votre navigateur** sur `http://localhost:4000/backoffice` pour tester le **Back-office (B1–B7)** !

---

## 4. Lancer l'Application Mobile React Native (Étape 3)

Ouvrez un **deuxième terminal** dans VS Code (cliquez sur le `+` dans la fenêtre du terminal) et tapez :

```bash
cd mobile
npm install
npx expo start
```

### Choisissez comment voir l'application :
- **Option A — La plus simple (dans le navigateur)** : appuyez sur la touche **`w`** dans le terminal. L'app mobile s'ouvre immédiatement dans Chrome !
- **Option B — Sur votre vrai téléphone (Android / iPhone)** :
  1. Assurez-vous que votre téléphone et votre PC sont sur le **même Wi-Fi**.
  2. Trouvez l'adresse IP locale de votre PC (Windows : `ipconfig` → adresse IPv4 ; Mac : `ifconfig | grep inet`).
  3. Ouvrez `mobile/src/api/client.js` et remplacez `10.0.2.2` par votre IP (ex: `http://192.168.1.15:4000/api`).
  4. Scannez le **QR Code** affiché dans le terminal avec l'application **Expo Go**.

---

## 5. Comptes de démonstration prêts à tester

### Application Mobile (Utilisatrice fictive)
- **Téléphone** : `+21620000001`
- **Code SMS simulé** : `123456`
- *Astuce* : testez le mot `"désespoir"` ou `"تعبانة برشا"` dans le Compagnon (M5) pour déclencher la détection de détresse et voir l'alerte apparaître dans le Back-office (B3) !

### Back-office Web (`http://localhost:4000/backoffice`)
Mot de passe pour tous les comptes : **`Chifaa2026!`**
- **Admin** : `admin@chifaa.demo`
- **Relecteur clinique (B2)** : `clinician@chifaa.demo`
- **Référent sécurité (B3)** : `safety@chifaa.demo`
- **Équipe contenu (B4)** : `content@chifaa.demo`
- **Responsable des données (B5, B6)** : `data@chifaa.demo`
