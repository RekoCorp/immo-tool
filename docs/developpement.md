# Développement

Site statique en modules JavaScript, sans dépendance ni compilation. La collecte est en Python.

```sh
pip install xlrd==2.0.1 xlwt==1.3.0
npm test                                # moteur, analyse et collecte
python tests/miroir.py                  # construit dist/ avec des données FICTIVES
python -m http.server -d dist 8000      # aperçu sur http://localhost:8000
```

Il faut Node 22 et Python 3.13, comme dans le workflow.

## Organisation

| Fichier | Rôle |
|---|---|
| `scripts/construire_donnees.py` | collecte les sources et calcule les fichiers du site |
| `scripts/controler.py` | refuse des données invraisemblables |
| `scripts/clients.mjs` | rejoue cinq clients témoins et l'audit de six profils fictifs sur les vraies données |
| `site/js/fraicheur.js` | date de chaque chiffre, rythme de la source, dernière relecture |
| `scripts/comparer.mjs` | effet du prix, du taux, de l'apport et de la ville, rejoué dans toutes les grandes villes |
| `scripts/veille.mjs` | détecte un changement de niveau du score et rédige l'alerte |
| `site/js/finance.js` | prêt, comparaison de prêts, impôts, rentabilité, acheter ou louer |
| `site/js/estimation.js` | ventes comparables et mesure d'erreur |
| `site/js/analyse.js` | verdict sur une annonce, plafond, points à vérifier |
| `site/js/local.js` | prix à viser, avis par ville, garages |
| `site/js/bail.js` | analyse d'une location, plafond légal |
| `site/js/chasse.js` | fréquence des ventes à un prix, lecture d'une annonce collée, liens de recherche |
| `site/js/projet.js` | feu vert personnel, leviers, villes voisines |
| `site/js/moment.js` | score national et signaux du marché |
| `site/js/classement.js` | classement des villes |
| `site/js/trouver.js` | sous-page Trouver et boîte « Coller une annonce » |
| `site/js/autres-offres.js` | sous-pages Garage et Louer pour moi |
| `site/js/valeur.js` | prix raisonnable, rentabilité locative, louer ou acheter |
| `site/js/suivi.js`, `louer.js`, `investir.js`, `profil.js`, `marche.js` (projet et national), `offre.js`, `villes.js`, `pret.js`, `parcours.js` | une page chacun |
| `site/js/installer.js`, `site/sw.js`, `site/manifeste.webmanifest` | application installable, copie hors connexion |
| `site/js/donnees.js`, `ui.js`, `graphiques.js`, `app.js` | accès aux données, composants, graphiques, navigation |
| `secours/` | dernière copie valable de chaque source, écrite par le workflow |
| `index.html` à la racine | page d'attente si Pages publie la branche au lieu du workflow |

`finance`, `estimation`, `analyse`, `local`, `bail`, `chasse`, `projet`, `moment`, `classement` et `valeur` calculent sans toucher à la page : les tests portent sur eux.

## Règles du projet

- Aucun `innerHTML` : une donnée externe ne doit pas pouvoir devenir du code.
- Aucune clé d'API, aucun service payant, aucune donnée personnelle dans le dépôt.
- Une hypothèse utilisée par un calcul est toujours affichée.
- Les actions GitHub sont épinglées par empreinte et suivies par Dependabot.

## Publication

`.github/workflows/publier.yml` enchaîne cinq tâches : `construire`, `archiver`, `publier`, `alerter`, `surveiller`.
Un push sur `main` republie avec les données en cache. Six fois par jour au plus, ou à la demande, tout est recollecté.
Une modification limitée à `secours/` ou à un fichier Markdown ne déclenche pas de publication.
