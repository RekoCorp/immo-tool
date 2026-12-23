# Entretien

## Installer une copie

1. Créez un dépôt **public** et poussez-y ces fichiers sur la branche `main`.
2. Settings → Pages → Source : **GitHub Actions**.
3. Actions → « Collecter et publier » → Run workflow.

La première collecte télécharge plusieurs années de ventes : comptez quelques dizaines de minutes.
Pour recevoir les alertes, gardez les Issues activées et suivez le ticket « Veille immobilière ».

## Ce qui est automatique

Chaque nuit, le workflow teste les calculs, collecte, contrôle la vraisemblance, rejoue cinq clients
témoins, publie, vérifie le site en ligne et envoie une alerte si le score
ou l'avis d'une ville suivie a changé de niveau. Les ventes ne sont retéléchargées que si l'État en publie de nouvelles.

## Ce qui se relit à la main

| Fichier | Contenu | Quand |
|---|---|---|
| `secours/usure.json` | taux d'usure, car la Banque de France refuse les robots de GitHub | chaque trimestre |
| `site/reperes.json` | prêt moyen d'un Français | tous les trois mois |
| `site/regles.json` | droits de mutation, impôts, calendrier DPE, règles de crédit, honoraires de location | janvier et juin |
| `SUIVIES` dans `site/js/local.js` | villes suivies par défaut et par l'alerte | si vos villes changent |

Mettez à jour `verifieLe` après chaque relecture de `site/regles.json` et de `site/reperes.json`.
Le site prévient quand les règles ont plus de 200 jours. Un taux d'usure périmé avertit sans bloquer.

## En cas de panne

| Symptôme | Ce qui se passe | Quoi faire |
|---|---|---|
| DVF ne répond pas | rien n'est publié, l'ancienne version reste en ligne | relancer le workflow plus tard |
| Une autre source échoue | sa copie dans `secours/` est utilisée, le site le signale après dix jours | rien, sauf si cela dure |
| Un client témoin échoue | la publication s'arrête | lire l'annotation dans l'exécution, corriger |
| Le site affiche « Mise à jour en cours » sans fin | Pages est réglé sur « Deploy from a branch » | choisir « GitHub Actions » dans Settings → Pages |

GitHub suspend les tâches planifiées d'un dépôt public après 60 jours sans activité. L'archivage des
données après chaque collecte crée un commit, ce qui l'évite en temps normal.
