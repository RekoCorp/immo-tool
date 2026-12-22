# Prix plafond

Savoir si un logement vaut son prix en France, jusqu'où monter, et avec quel prêt.
Site statique gratuit : ni serveur, ni clé d'API, ni IA. Les données se rafraîchissent seules chaque mardi.

## Mise en ligne

1. Créer un dépôt **public** vide sur GitHub et y pousser ces fichiers sur la branche `main`.
2. Settings → Pages → Source : **GitHub Actions**.
3. Actions → « Collecter et publier » → Run workflow.

La première collecte télécharge cinq années de ventes, ce qui peut prendre plusieurs dizaines de minutes.

## Ce que fait l'outil

| Écran | Question |
|---|---|
| Marché | Mon projet passe-t-il ? Sinon, quels leviers, quelles villes voisines ? Score national de 0 à 100 |
| Offre | Le prix est-il bon ? Quel est mon plafond ? Quelle première offre ? Quels points bloquent ? |
| Villes | Où acheter ? Comment évoluent les prix, par mois, trimestre, année ? Pourquoi ? |
| Prêt | Mon taux est-il bon ? Combien coûte le crédit, sur quelle durée, combien puis-je emprunter ? |
| Parcours | Que vérifier, dans quel ordre, avec quelles échéances ? |

## Sources

| Donnée | Source | Rythme |
|---|---|---|
| Ventes réelles | DVF géolocalisé, data.gouv.fr | semestriel |
| Indice des prix | Notaires-INSEE, API BDM | trimestriel |
| Prix et taux depuis 1970 | BRI, INSEE, OCDE, BCE | mensuel ou trimestriel |
| Revenus, durée des prêts, nombre de ventes | IGEDD | mensuel ou annuel |
| Contrôle de nos médianes | Statistiques DVF d'Etalab | semestriel |
| Taux de crédit | BCE, secours DBnomics | mensuel |
| Taux d'usure | Banque de France | trimestriel, à la main |
| Loyers | Carte des loyers, ANIL | annuel |
| Logements vacants, zonage ABC, taxe foncière | data.gouv.fr, DGFiP | annuel |
| Adresse, risques, DPE | IGN, Géorisques, ADEME | en direct, depuis le navigateur |

## Alerte

Chaque mardi, le score national est comparé au précédent. S'il change de niveau, le ticket « Veille immobilière »
reçoit un message et GitHub prévient le propriétaire par e-mail. Aucune donnée personnelle n'y figure.

## Clients témoins

Avant chaque mise en ligne, `scripts/clients.mjs` rejoue cinq profils fictifs sur les vraies données : première acheteuse,
famille, bailleur, petit budget, couple proche de la retraite. Si un levier affiché ne fait pas vraiment passer le projet,
la publication s'arrête et la version précédente reste en ligne.

## Entretien

Le taux d'usure se met à jour à la main chaque trimestre dans `secours/usure.json` : la Banque de France
refuse les robots de GitHub. Périmé, il alerte sans bloquer.

`site/reperes.json` contient le prêt moyen (montant, durée, apport, endettement), à relire tous les trois mois.

Dernier point manuel : les règles légales, dans `site/regles.json`
(droits de mutation, impôts, calendrier DPE). Relisez-les en janvier et en juin et mettez à jour
`verifieLe`. Au-delà de 200 jours, le site affiche un avertissement.

Si DVF échoue, rien n'est publié et l'ancienne version reste en ligne. Si une autre source échoue,
la copie de `secours/` est utilisée et le site le signale.

## Développer

```sh
npm test                                   # moteur, analyse et pipeline
python tests/miroir.py                     # construit dist/ avec des données FICTIVES
python -m http.server -d dist 8000
```

| Fichier | Rôle |
|---|---|
| `scripts/construire_donnees.py` | collecte et calcule les médianes |
| `site/js/finance.js` | prêt, impôts, rentabilité, acheter ou louer |
| `site/js/estimation.js` | ventes comparables et mesure d'erreur |
| `site/js/analyse.js` | verdict, plafond, alertes |

Aide à la décision, pas un conseil financier, fiscal ou juridique.
Données sous Licence Ouverte 2.0. Loyers : estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin. Police Archivo : licence OFL.
