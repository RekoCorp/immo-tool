# Immo

Savoir si c'est le moment d'acheter en France, si une annonce vaut son prix, jusqu'où monter et avec quel prêt.

**Ouvrir l'outil : https://rekocorp.github.io/immo-tool/**

Gratuit, sans compte, sans publicité et sans IA. Il fonctionne sur téléphone et sur ordinateur.
Vos saisies restent dans votre navigateur.

## D'où viennent les chiffres, et quand

**L'outil relit ses sources tout seul, avec un passage programmé toutes les 2 heures. Les taux sont aussi relus à chaque ouverture, puis toutes les 15 minutes.**
GitHub peut retarder ou sauter un passage. Un chiffre ne change que lorsque l'organisme en publie un nouveau.

| Chiffre | Source | Nouveau chiffre |
|---|---|---|
| Prix des ventes réelles | [DVF, data.gouv.fr](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees) | deux fois par an |
| Évolution des prix | [Notaires-INSEE](https://www.insee.fr/fr/statistiques/serie/010567059) | chaque trimestre |
| Taux moyen et montant des crédits | [BCE, Banque de France](https://data.ecb.europa.eu/data/datasets/MIR) | chaque mois |
| Taux des États de la zone euro | [BCE](https://data.ecb.europa.eu/data/datasets/YC) | chaque jour ouvré |
| Taux d'usure | [Banque de France](https://www.banque-france.fr/fr/statistiques/taux-et-cours) | chaque trimestre, saisi à la main |
| Loyers par commune | [ANIL](https://www.data.gouv.fr/datasets/carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025) | chaque année |
| Loyers plafonds légaux | [arrêtés compilés par Logio](https://github.com/barany852/encadrement-loyers-open) | à chaque arrêté |
| Indice de référence des loyers | [INSEE](https://www.insee.fr/fr/statistiques/serie/001515333) | chaque trimestre |
| Revenus par commune | [INSEE, Filosofi](https://www.insee.fr/fr/statistiques/8984752) | chaque année |
| Logements vides, zones tendues, taxe foncière | [data.gouv.fr](https://www.data.gouv.fr/), [DGFiP](https://data.economie.gouv.fr/explore/dataset/fiscalite-locale-des-particuliers/) | chaque année |
| Prix face aux loyers et aux revenus | [OCDE](https://www.oecd.org/en/data/indicators/housing-prices.html) | chaque trimestre |
| Prix depuis 1970, revenus depuis 1965 | [BRI](https://data.bis.org/topics/RPP), [IGEDD](https://www.igedd.developpement-durable.gouv.fr/prix-immobilier-evolution-a-long-terme-a1048.html) | chaque trimestre, chaque année |
| Adresse, risques, DPE | IGN, Géorisques, ADEME | en direct, à votre demande |

La date exacte de chaque chiffre et sa dernière relecture sont dans l'outil : [Les données](https://rekocorp.github.io/immo-tool/#donnees).

## Ce que fait l'outil

| Page | Questions auxquelles elle répond |
|---|---|
| Suivi | Le taux moyen des crédits, chaque ville suivie, prix à viser, prix ou taux, dates de mise à jour |
| Louer | Trouver une location pour y vivre : bon loyer, plafond légal, annonces, pièges, étapes |
| Acheter | Trouver au bon prix, analyser une annonce, un garage, son projet, étapes |
| Investir | Acheter pour louer : rentable ou non, cinq épreuves d'investisseurs, prix maximal |
| Plus | Mes infos saisies une seule fois, comparaison des villes et des prêts, sources |

## Commencer

1. Remplissez « Mes infos » une seule fois. Sur la page Suivi, ajoutez ou retirez des villes. Dijon et Lyon sont suivies par défaut.
2. Dans Acheter, « Mon projet » dit si votre budget passe, et sinon ce qui manque.
3. Dans Acheter ou Louer, « Trouver » ouvre les recherches déjà réglées sur votre prix. Copiez le texte d'une annonce et collez-le : l'analyse se remplit seule.
4. Reportez vos critères dans vos alertes d'annonces, puis passez chaque annonce dans « Analyser ». Une bonne affaire réussit trois examens : bon prix, bon taux, achat gagnant.
5. Pas encore : suivez les leviers proposés et regardez les villes où le même projet passe déjà.
6. Dès le premier devis, comparez les banques dans « Comparer des prêts ».

## L'installer sur son téléphone

Ouvrez le site, puis touchez « Installer » dans le bandeau tout en haut. L'outil prend sa place sur l'écran d'accueil et
s'ouvre en plein écran, sur iPhone comme sur Android.

## Être prévenu

L'avis d'achat de Dijon et de Lyon et le score national sont recalculés à chaque mise à jour. Si l'un change de niveau, le ticket
« Veille immobilière » reçoit un message, et GitHub envoie un e-mail à ceux qui le suivent.

## Documentation

- [Méthode](docs/methode.md) : d'où viennent les données, comment sont calculés le score, le feu vert et le prix plafond, et leurs limites.
- [Audit](docs/audit.md) : le prix ou le taux, règles de grands investisseurs, tests et limites.
- [Entretien](docs/entretien.md) : installer une copie, ce qui est automatique, ce qui se relit à la main, que faire en cas de panne.
- [Développement](docs/developpement.md) : organisation du code, tests, publication.

## Limites

Aide à la décision, pas un conseil financier, fiscal ou juridique. L'état du bien, l'étage, la vue et
l'extérieur ne figurent pas dans les données publiques : ils se jugent sur place.

Données sous Licence Ouverte 2.0. Loyers : estimations ANIL, à partir des données du Groupe SeLoger et
de leboncoin. Police Archivo : licence OFL.
