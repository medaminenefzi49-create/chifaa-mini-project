# CHIFAA — revue et corrections de démonstration

Cette archive est une copie corrigée du projet fourni. Le dossier original de l'ordinateur n'est pas modifié.

## Corrections principales

- Ajout d'une réponse de présentation de CHIFAA en français et en derja, ainsi qu'une réponse aux salutations.
- Les demandes de diagnostic ou de posologie et les messages de détresse restent prioritaires sur les réponses générales.
- Le chatbot ne recherche et ne cite que les fiches `Clinically approved`, non fictives (`is_fictional = FALSE`) et non expirées.
- Les fiches fictives générées pour la démonstration restent en `Draft`.
- Le back-office refuse la validation clinique d'une fiche fictive.
- Suppression des faux numéros de ligne d'écoute dans les messages de démonstration.
- Vérification qu'un `session_id` fourni appartient bien à l'utilisateur connecté.
- Restauration de la dernière session de conversation dans l'application mobile.
- L'écran Bibliothèque explique clairement quand aucune fiche médicale réelle validée n'est disponible.
- Le profil santé ne présume plus automatiquement que le type de cancer est « Breast ».
- Le login de démonstration exige le code SMS `123456`.
- Ajout d'une migration SQL non destructive pour retirer l'approbation des fiches fictives déjà présentes dans une base existante.

## Vérifications effectuées ici

- `node --check` sur tous les fichiers JavaScript du projet : réussi.
- Lecture/validation de tous les fichiers JSON : réussie.
- Tests directs des détecteurs de détresse, de diagnostic/posologie, des questions de présentation CHIFAA en français et en arabe, et des salutations : réussis.

La suite complète `npm test` n'a pas pu être exécutée dans l'environnement de revue, car l'archive ne contient pas `node_modules` et la dépendance `jsonwebtoken` n'y est donc pas installée. Elle devra être relancée après installation des dépendances sur l'ordinateur.

## Important avant utilisation

- Ne relancez pas `npm run seed` sur une base existante à conserver : ce script exécute un `TRUNCATE` et réinitialise les données de démonstration.
- Pour une base qui contient déjà les anciennes fiches fictives approuvées, exécutez une seule fois `database/safety_demo_cleanup.sql`. Cette migration ne supprime pas les utilisateurs ni les autres données ; elle retire uniquement l'approbation des fiches fictives et leurs références dans les messages.
- Les fiches, organisations, utilisateurs et conversations de seed sont des données fictives. Elles ne doivent pas être présentées comme des sources médicales ou des services réels.
- Cette application reste une démonstration étudiante, pas un dispositif médical ni un service d'urgence.
