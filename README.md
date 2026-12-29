# Phare de voix (nom provisoire)

Un phare qui s’allume quand tu parles trop fort, pour ne pas avoir à surveiller ton téléphone.

L’appli est faite pour les personnes qui ont de la difficulté à doser le volume de leur voix.
Elle est séparée des autres applis de DIYu : son propre code, son propre dépôt, ses propres réglages.

## Comment ça marche

1. **Réglage.** La personne parle comme à quelqu’un en face d’elle, puis touche « Ce volume est bon ». Quelqu’un de confiance peut confirmer : quand c’est difficile de doser sa voix, c’est difficile aussi de juger ce qui est normal.
2. **Écoute.** Le téléphone mesure le volume 20 fois par seconde. L’écran s’assombrit après 20 secondes pour ne pas déranger.
3. **Signal.** Si la voix reste trop forte environ 1 seconde, l’écran éclaire, le téléphone vibre (Android) et un son doux peut jouer. Ensuite, 5 secondes de répit.

## Les fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Les écrans et tous les textes |
| `style.css` | Les couleurs, la mise en page, le clignotement |
| `moteur.js` | Décide si c’est trop fort. Aucun lien avec l’écran ni le micro |
| `mesure.js` | Transforme le son en un nombre, toutes les 50 ms, puis l’oublie |
| `app.js` | Le micro, les boutons, le signal, les réglages |
| `sw.js` | Garde une copie de l’appli pour l’ouvrir sans réseau |

Aucune bibliothèque, aucune étape de construction : on modifie un fichier, on l’envoie, c’est en ligne.

## Où changer quoi

Dans `app.js`, en haut, l’objet `reglages` :

- `marge` : combien de décibels au-dessus de la voix normale avant d’avertir (9 au départ). Parler fort ajoute environ 6 dB, très fort 12, crier 18.
- `attente` : combien de secondes trop fort avant d’avertir (1 au départ). Une toux ne compte pas.
- `pause` : le répit entre deux signaux (5 secondes).

Dans `style.css`, l’animation `clignoter` règle les éclairs. **Ne jamais dépasser 3 éclairs par seconde** : c’est la limite de sécurité pour l’épilepsie.

## Vie privée

- Le son n’est ni enregistré ni envoyé. Seul un nombre, le volume, est calculé, puis oublié.
- La page n’a le droit de charger que ses propres fichiers (ligne `Content-Security-Policy` dans `index.html`).
- Les réglages restent dans le téléphone.

## Essayer sur un ordinateur

Le micro marche seulement en `https` ou sur `localhost`. Dans le dossier de l’appli :

```
python3 -m http.server 8000
```

Puis ouvrir `http://localhost:8000`.

## Limites connues

- **iPhone :** Safari ne permet pas à une page web de faire vibrer le téléphone. Il reste l’écran et le son. La vibration demandera une vraie application.
- **Le micro ne sait pas qui parle.** Quelqu’un qui crie à côté peut déclencher le signal.
- **La distance compte.** Si le téléphone change de place (de la table à la poche), il faut refaire le réglage.
- L’appli aide à s’ajuster. Elle ne soigne rien et ne remplace pas un suivi professionnel.

## À vérifier sur un vrai téléphone

- [ ] iPhone : le micro s’ouvre, la mer suit la voix, l’écran éclaire.
- [ ] iPhone : l’écoute continue-t-elle quand on verrouille l’écran, dans Safari et une fois l’appli installée ?
- [ ] iPhone : le son doux s’entend-il dans un écouteur pendant que le micro écoute ?
- [ ] Android : la vibration se sent-elle dans une poche, écran assombri ?
- [ ] Les deux : combien de pile pour une heure d’écoute ?

© 2026 DIYu. Tous droits réservés, voir `LICENSE`.
