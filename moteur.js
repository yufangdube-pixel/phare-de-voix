// Phare de voix : le détecteur.
// Le détecteur ne connaît ni l’écran ni le micro : il reçoit la puissance du son toutes les 50 ms et dit quand avertir.
// Tout est en décibels (dB). Repère : parler fort ajoute environ 6 dB à une voix normale, très fort 12 dB, crier 18 dB.
const DT = 0.05; // durée d’une mesure, en secondes
const borner = (v, min, max) => Math.max(min, Math.min(max, v));
const enDb = (puissance) => 10 * Math.log10(puissance + 1e-10); // 1e-10 évite le logarithme de zéro quand le micro est muet
const centile = (liste, part) => [...liste].sort((a, b) => a - b)[Math.floor((liste.length - 1) * part)];
const garder = (liste, valeur, max) => { liste.push(valeur); if (liste.length > max) liste.shift(); };

class Detecteur {
  constructor(reglages) {
    this.reglages = reglages; // { marge, attente, pause }, lus à chaque mesure : un changement s’applique tout de suite
    this.ref = null;          // la voix normale de la personne, mesurée pendant le réglage
    this.brut = [];           // 1,5 s de mesures brutes
    this.niveaux = [];        // 20 s de niveaux lissés
    this.fond = -90;          // le bruit autour
    this.affiche = -90;       // le niveau montré à l’écran (monte vite, redescend doucement)
    this.jauge = 0;           // se remplit quand la voix dépasse le seuil, se vide quand elle redescend
    this.repos = 0;           // temps restant avant de pouvoir avertir de nouveau
    this.n = 0;
  }

  // La limite : la voix normale + la marge choisie. Dans le bruit, tout le monde parle plus fort : la limite monte aussi.
  get seuil() {
    if (this.ref === null) return null;
    const gene = borner(this.fond - (this.ref - 15), 0, 30); // le bruit compte seulement s’il s’approche de la voix
    return Math.max(this.ref + this.reglages.marge + gene * 0.4, this.fond + 8);
  }

  // Une voix varie sans arrêt (syllabes, pauses). Un ventilateur ou une balayeuse, presque pas.
  get bouge() { return centile(this.brut, 0.9) - centile(this.brut, 0.1) > 5; }

  ajouter(puissance) {
    garder(this.brut, enDb(puissance), 30);
    const derniers = this.brut.slice(-4); // moyenne sur 200 ms
    const niveau = enDb(derniers.reduce((s, db) => s + 10 ** (db / 10), 0) / derniers.length);
    garder(this.niveaux, niveau, 400);
    if (this.n++ % 10 === 0) this.fond = centile(this.niveaux, this.niveaux.length < 200 ? 0 : 0.05); // le bruit autour = ce qui reste quand la voix fait une pause
    this.affiche += (niveau - this.affiche) * (niveau > this.affiche ? 0.5 : 0.12);

    const seuil = this.seuil;
    if (seuil === null) return { niveau, affiche: this.affiche, seuil, etat: 'reglage', alerte: false };

    let alerte = false;
    if (this.repos > 0) this.repos -= DT;
    else {
      if (niveau > seuil && this.bouge) this.jauge += DT;
      else if (niveau < seuil - 4) this.jauge -= DT / 3; // se vide plus lentement : les petits trous entre les mots ne remettent pas tout à zéro
      this.jauge = Math.max(0, this.jauge);
      if (this.jauge >= this.reglages.attente - 1e-6) { alerte = true; this.jauge = 0; this.repos = this.reglages.pause; }
    }
    const soutenu = centile(this.niveaux.slice(-30), 0.7);
    const etat = soutenu > seuil - 4 ? 'monte' : soutenu > this.ref - 12 ? 'bon' : 'silence';
    return { niveau, affiche: this.affiche, seuil, etat, alerte };
  }

  // Retient la voix des 5 dernières secondes comme « voix normale ». Répond false s’il n’y avait pas de voix.
  regler() {
    const fond = centile(this.niveaux.length ? this.niveaux : [-90], 0.05);
    const voix = this.niveaux.slice(-100).filter((n) => n > fond + 8 && n > -75);
    if (voix.length < 20) return false; // il faut au moins 1 s de vraie voix
    this.ref = centile(voix, 0.7);
    this.fond = fond; this.jauge = 0; this.repos = 1;
    return true;
  }
  exporter() { return this.ref; }
  reprendre(ref) { this.ref = ref; this.jauge = 0; this.repos = 1; }
}
