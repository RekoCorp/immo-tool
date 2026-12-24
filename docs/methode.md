# Méthode

## Sources

| Donnée | Source | Rythme |
|---|---|---|
| Ventes réelles | DVF géolocalisé, data.gouv.fr | semestriel |
| Contrôle de nos prix médians | Statistiques DVF d'Etalab | semestriel |
| Indices des prix, France et zones locales | Notaires-INSEE, API BDM | trimestriel |
| Prix depuis 1970 | BRI, puis INSEE | trimestriel |
| Taux des crédits et production | BCE, copie DBnomics en secours | mensuel |
| Taux de l'État à 10 ans | OCDE | mensuel |
| Revenus, ménages, durée des prêts, nombre de ventes | IGEDD | mensuel ou annuel |
| Niveau de vie médian par commune | INSEE, Filosofi, API Melodi | annuel |
| Prix comparés aux loyers et aux revenus | OCDE | trimestriel |
| Taux d'usure | Banque de France | trimestriel, saisi à la main |
| Taux à 10 ans des États de la zone euro | BCE, copie DBnomics | chaque jour ouvré |
| Loyers | Carte des loyers, ANIL | annuel |
| Loyers plafonds légaux | arrêtés préfectoraux, compilés en données ouvertes par Logio | à chaque arrêté |
| Zones tendues, indice de référence des loyers | ministère de la Transition écologique, INSEE | annuel, trimestriel |
| Logements vacants, zonage ABC, taxe foncière | data.gouv.fr, DGFiP | annuel |
| Adresse, risques, DPE | IGN, Géorisques, ADEME | en direct, depuis le navigateur |

## Le bon moment, ville par ville

Pour chaque ville suivie, l'outil calcule un **prix à viser** et le compare au prix médian constaté.

- **Pour y vivre** : le prix où acheter bat la location du même bien au bout de 8 ans, réglable. Le calcul compte
  frais d'achat et de revente, crédit, copropriété non payée par un locataire, taxe foncière et entretien. Il suppose
  10 % d'apport, des prix et des loyers à +1 % par an, et une épargne placée à 2,5 %.
- **Pour louer** : le prix où le loyer couvre crédit, charges et impôts, dans le meilleur régime fiscal, à 30 % d'imposition.
- **Garage** : le prix où il rapporte 6 % net. Aucune source publique ne donne le loyer des garages : vous le relevez.

| Écart entre le prix constaté et le prix à viser | Avis |
|---|---|
| déjà en dessous | C'est le moment |
| moins de 10 % à gagner | Oui, en négociant |
| de 10 à 25 % | Seulement une bonne affaire |
| plus de 25 % | Pas maintenant |

La courbe refait ce calcul à chaque trimestre, avec le taux de l'époque et le loyer actuel ramené au passé par l'indice officiel.
Changer une hypothèse déplace le prix à viser : c'est un repère pour décider, pas une valeur exacte.

### Le baromètre

En haut de la première page : le taux moyen des crédits immobiliers signés en France (BCE et Banque de France, hors
renégociations et hors assurance), puis un cadran par ville suivie.

- **Prix estimé aujourd'hui** : le prix médian des 12 derniers mois de ventes, ramené au dernier trimestre publié avec
  l'indice Notaires-INSEE le plus local. Lyon a son propre indice d'appartements ; Dijon suit celui de la province.
  Tous les prix médians du site sont ramenés de la même façon.
- **Position du curseur** : l'écart entre ce prix et le prix à viser. Chaque avis du tableau ci-dessus occupe un quart du cadran.
- **Repère vide** : la même mesure un an plus tôt, avec les prix, le taux et les loyers d'alors. Sous 2 points
  d'écart, l'outil parle de « peu de changement ».

| Ce qui bouge | Rythme de publication |
|---|---|
| Taux des États de la zone euro | chaque jour ouvré |
| Taux moyen des crédits | chaque mois |
| Indice des prix | chaque trimestre |
| Ventes réelles | deux fois par an |

L'outil relit tout jusqu'à douze fois par jour. À chaque ouverture, puis toutes les 15 minutes, il relit aussi le taux des crédits auprès de la BCE, ou de sa copie chez DBnomics. Aucune source gratuite ne donne le prix du jour d'une ville : c'est une estimation.

### Le prix ou le taux

La page Suivi compare les deux, avec des chiffres recalculés à chaque mise à jour.

- **Équivalence** : rabais qui donne la même mensualité qu'une baisse du taux, sur 25 ans.
- **Histoire** : pour chaque année depuis 1970, gain réel des logements (BRI) sur les 10 ans suivants, selon que l'année
  était parmi le tiers le plus bas ou le plus haut, en prix comparés aux revenus (IGEDD), puis en taux de l'État à 10 ans (OCDE).
  Les périodes se chevauchent : il y a peu de cycles indépendants. C'est une tendance, pas une preuve.
- **Conseils** : sept stratégies rejouées dans toutes les villes de plus de 20 000 habitants (`scripts/comparer.mjs`).

L'outil n'affiche plus de « taux rentable » : personne ne le choisit, et il dépendait surtout du prix. Voir l'[audit](audit.md).

### Les cinq épreuves d'un achat à louer

| Épreuve | Réussie si |
|---|---|
| Il rapporte plus que le crédit ne coûte | loyer moins charges, divisé par le coût total, au moins égal au taux du crédit |
| Le prix laisse une marge | au moins 10 % sous le prix courant de la ville |
| Le loyer paie tout | rien à ajouter chaque mois après crédit, charges et impôts |
| Il résiste au pire | argent récupéré malgré un loyer 10 % plus bas et des prix et loyers immobiles jusqu'à la revente |
| Il y a des locataires | au plus 6 % de logements vides depuis plus de deux ans |

Les seuils de 10 % et de 6 % sont des choix de prudence de l'outil, pas des vérités. Le prix annoncé fait passer les quatre premières.

### Loyer et prix selon la surface

Les loyers sont affichés pour 35, 55 et 60 m² (`TAILLES` dans `site/js/suivi.js`), plus la surface de « Mes infos ».
L'ANIL publie le loyer d'un petit appartement (37 m²) et d'un grand (72 m²). L'outil en tire une courbe par ville.
Contrôle : elle retrouve le troisième loyer publié, à 52 m², avec 1,2 % d'erreur médiane sur 34 900 communes.
Sous 30 m², le prix d'achat est lui aussi relevé, de l'écart mesuré dans les ventes de la ville, 15 % à défaut.

### Combien ça devrait coûter

La fourchette ne part ni des annonces ni de l'avis des agences. Quatre repères, en euros par m² :

| Repère | Calcul |
|---|---|
| Face au loyer | le prix à viser pour y vivre : au-dessus, louer coûte moins cher |
| Face aux revenus de la ville | ce que paie un foyer au revenu médian local (INSEE), avec un tiers de ses revenus sur 20 ans. Un couple pour un appartement, un couple et deux enfants pour une maison |
| Retour à la normale face aux revenus | prix actuel ramené à la moyenne de long terme de l'OCDE, France entière |
| Retour à la normale face aux loyers | même calcul, comparé aux loyers |

La fourchette garde les deux repères du milieu. Limite : l'OCDE mesure le pays, pas la ville. Une ville qui s'écarte
durablement du reste de la France peut rester chère longtemps.

### Acheter pour louer

Le projet « se paie seul » si le loyer couvre crédit, charges et impôts dès la première année et en moyenne, dans le
meilleur régime fiscal. Sinon l'outil cherche le prix, le loyer, le taux ou l'apport qui y suffirait. L'avis orange
signale un gain annuel d'au moins 4 % sur l'apport, revente comprise, malgré un complément à verser chaque mois.

## Trouver une bonne affaire

Les ventes réelles des deux dernières années donnent la part conclue à votre prix à viser ou moins, par zone d'environ
500 mètres et par taille. Une zone affichée compte au moins 20 ventes. Un prix bas peut venir de l'état du bien ou du
secteur : seule l'analyse d'une annonce compare au voisinage immédiat.

Aucun site d'annonces n'offre d'accès libre et gratuit à ses données. L'outil ouvre donc leurs recherches déjà réglées,
sans copier leurs annonces. Le texte que vous collez est lu dans votre navigateur ; seule l'adresse part au service
public d'adresses.

## Une location pour se loger

Le loyer charges comprises est comparé au loyer d'annonce de la ville, majoré de 10 % pour un meublé. Là où un arrêté
existe, l'adresse donne le quartier, puis le plafond légal selon les pièces, l'époque et le meublé. Sans année de
construction, le plafond le plus élevé est retenu : un dépassement signalé est alors certain. Le dépôt de garantie et les
honoraires sont comparés à leurs maximums légaux. Seul l'arrêté préfectoral fait foi.

## Une bonne affaire : trois examens

Un achat, même pour y habiter, n'est déclaré « bonne affaire » que s'il réussit les trois examens.

| Examen | Réussi si |
|---|---|
| Bon prix | prix et travaux au moins 10 % sous les ventes comparables, décote réglable |
| Bon taux | votre devis ne dépasse pas la moyenne des crédits signés |
| Achat gagnant | pour habiter, mieux que louer sur votre durée ; pour louer, le loyer paie crédit, charges et impôts |

Sans devis de prêt, le deuxième examen reste « à confirmer » : l'outil ne donne pas de feu vert complet.

## Le feu vert personnel

Tenir dans le budget ne suffit pas : le **prix à viser** est la plus basse de trois limites, votre budget, l'achat gagnant
et la décote exigée. Le feu ne passe au vert que si le prix courant est sous ce prix.

Le prix du projet est le prix médian au m² de la ville multiplié par la surface. Le projet passe s'il
satisfait deux juges :

- **votre confort** : la mensualité, assurance comprise, reste sous votre maximum. En location, la somme à
  ajouter chaque mois après loyer, crédit, charges et impôts reste sous votre limite ;
- **la banque**, si vous donnez vos revenus : la mensualité et vos crédits en cours restent sous 35 % des
  revenus. En location, 70 % du loyer s'ajoute aux revenus.

Sinon, l'outil cherche ce qui le ferait passer : prix, surface, apport, taux, durée, appartement au lieu
d'une maison, ville à moins de 40 km. Il ne propose pas ce qui n'est pas un plan : plus de dix ans d'épargne,
ou une baisse de taux de plus de 1,5 point.

Un champ vide utilise une hypothèse affichée : apport de 10 % du prix, prêt sur 25 ans, dernier taux moyen
publié, assurance de 0,30 % par an.

## Le score national

| Poids | Composante | Calcul |
|---|---|---|
| 60 % | Pouvoir d'achat | m² finançables par un ménage moyen, entre le pire et le meilleur niveau depuis 2000 |
| 20 % | Négociation | évolution des prix sur un an : une baisse fait monter le score |
| 20 % | Crédit | évolution du taux sur six mois : une baisse fait monter le score |

À partir de 65, « Fenêtre ouverte ». À partir de 45, « On s'en approche ». En dessous, « Patience active ».

La page affiche ce que les prix ont fait, inflation déduite, dans les cinq ans suivant un score haut ou bas.
Cette épreuve ne couvre que deux cycles, et les revenus récents sont prolongés à leur dernier niveau connu :
c'est un indice, pas une prévision.

## Le prix d'une annonce

1. Les ventes comparables proches sont ramenées au prix d'aujourd'hui avec l'indice local.
2. Les ventes à moins de la moitié ou à plus du double de la médiane locale sont écartées.
3. La méthode est rejouée sur les ventes voisines pour afficher son erreur habituelle.
4. Le prix plafond est la plus basse de vos limites : décote exigée, achat gagnant ou rentabilité, banque, maximum personnel.
5. La première offre se place entre 4 et 8 % sous le plafond, pour garder une marge de négociation.

## Limites connues

- En Alsace, en Moselle et à Mayotte, l'État ne publie pas les ventes. Saisissez le prix au m² constaté.
- Les ventes sont publiées avec plusieurs mois de retard, les taux avec environ deux mois.
- Les loyers sont des estimations tirées d'annonces, parfois calculées sur plusieurs communes.
- Avant 2021, le prix moyen au m² est reconstitué à partir des indices.
- L'État classe les garages vendus seuls en « dépendances », avec quelques caves : le prix médian peut être tiré vers le bas.
- Le loyer de référence est une moyenne de ville : il ignore le quartier et l'état.
- Les aides (prêt à taux zéro, Action Logement, aides locales) sont signalées, pas calculées.
