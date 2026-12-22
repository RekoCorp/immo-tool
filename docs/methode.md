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
| Taux d'usure | Banque de France | trimestriel, saisi à la main |
| Loyers | Carte des loyers, ANIL | annuel |
| Logements vacants, zonage ABC, taxe foncière | data.gouv.fr, DGFiP | annuel |
| Adresse, risques, DPE | IGN, Géorisques, ADEME | en direct, depuis le navigateur |

## Le feu vert personnel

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
4. Le prix plafond est la plus basse de vos limites : marché, banque, maximum personnel, rentabilité.
5. La première offre vise le bas du marché, sans descendre à plus de 8 % sous le plafond.

## Limites connues

- En Alsace, en Moselle et à Mayotte, l'État ne publie pas les ventes. Saisissez le prix au m² constaté.
- Les ventes sont publiées avec plusieurs mois de retard, les taux avec environ deux mois.
- Les loyers sont des estimations tirées d'annonces, parfois calculées sur plusieurs communes.
- Avant 2021, le prix moyen au m² est reconstitué à partir des indices.
- Les aides (prêt à taux zéro, Action Logement, aides locales) sont signalées, pas calculées.
