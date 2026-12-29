// Phare de voix : la mesure du son.
// Ce petit programme tourne à part, dans le moteur audio du navigateur. Il continue même quand l’écran est occupé.
// Il additionne le son pendant 50 ms, envoie un seul nombre (la puissance), puis oublie tout. Aucun son n’est gardé.
registerProcessor('mesure', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.somme = 0;
    this.n = 0;
  }
  process([entree]) {
    for (const v of entree[0] || []) {
      this.somme += v * v;
      this.n++;
      if (this.n >= sampleRate * 0.05) {
        this.port.postMessage(this.somme / this.n);
        this.somme = 0;
        this.n = 0;
      }
    }
    return true;
  }
});
