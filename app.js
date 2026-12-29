// Phare de voix : les écrans, le micro et le signal. Le calcul « est-ce trop fort ? » est dans moteur.js.

const $ = (id) => document.getElementById(id);

/* ---------- Réglages, gardés seulement sur ce téléphone ---------- */
const CLE = 'phare-de-voix';
const reglages = {
  marge: 9,          // combien de dB au-dessus de la voix normale avant d’avertir
  attente: 1,        // combien de secondes trop fort avant d’avertir : une toux ne compte pas
  pause: 5,          // combien de secondes de répit entre deux signaux
  ecran: 'clignote', // clignote, fixe ou rien
  vibration: true,
  son: false,
  ref: null,         // la voix normale de la personne, en dB
};
try { Object.assign(reglages, JSON.parse(localStorage.getItem(CLE))); } catch {}
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(reglages)); } catch {} };

const iPhone = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const peutVibrer = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;
const moinsDeMouvement = matchMedia('(prefers-reduced-motion: reduce)');

let detecteur = new Detecteur(reglages);
let audio, flux;              // le moteur audio et le micro
let minuterie;                // la mesure de secours, ou la démo
let verrou;                   // garde l’écran allumé
let demo = false, doigt = null;
let derniereMesure = 0;       // pour voir si le micro s’est arrêté
let dernierToucher = 0;       // pour savoir quand assombrir l’écran
let hauteur = 34, cible = 34; // hauteur de la mer, en % de l’écran (la limite est à 64 %)

/* ---------- Écrans ---------- */
const visible = () => document.querySelector('[data-ecran]:not([hidden])').dataset.ecran;
const allumerLampe = (force) => document.documentElement.style.setProperty('--lampe', force.toFixed(2));

function montrer(nom) {
  for (const ecran of document.querySelectorAll('[data-ecran]')) ecran.hidden = ecran.dataset.ecran !== nom;
  document.body.classList.toggle('avec-limite', nom === 'ecoute');
  document.body.classList.remove('en-veille');
  dernierToucher = performance.now();
  if (nom === 'accueil') {
    const dejaRegle = reglages.ref !== null;
    $('commencer').textContent = dejaRegle ? 'Reprendre' : 'Commencer';
    $('ajuster').hidden = !dejaRegle;
  }
  if (nom === 'accueil' || nom === 'bloque') { cible = 34; allumerLampe(0); }
}

/* ---------- Micro ---------- */
async function ouvrirMicro() {
  audio = new (window.AudioContext || window.webkitAudioContext)(); // pendant le toucher : Safari l’exige
  audio.resume();
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('absent');

  // Sans ces trois « false », le téléphone égalise le volume tout seul : parler fort ou doucement donnerait le même résultat.
  flux = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  flux.getTracks()[0].onended = microCoupe;
  audio.resume();

  // On garde les sons de la voix : sous 120 Hz, c’est surtout du frottement ; au-dessus de 5 000 Hz, des sifflements.
  const sansGraves = new BiquadFilterNode(audio, { type: 'highpass', frequency: 120 });
  const sansAigus = new BiquadFilterNode(audio, { type: 'lowpass', frequency: 5000 });
  audio.createMediaStreamSource(flux).connect(sansGraves).connect(sansAigus);

  try {
    await audio.audioWorklet.addModule('mesure.js');
    const mesure = new AudioWorkletNode(audio, 'mesure');
    mesure.port.onmessage = (e) => recevoir(e.data);
    const muet = new GainNode(audio, { gain: 0 }); // on mesure la voix, mais on ne la rejoue pas
    sansAigus.connect(mesure).connect(muet).connect(audio.destination);
  } catch { // vieux navigateur : on regarde le son 20 fois par seconde
    const analyse = new AnalyserNode(audio, { fftSize: 2048 });
    const son = new Float32Array(2048);
    sansAigus.connect(analyse);
    minuterie = setInterval(() => {
      analyse.getFloatTimeDomainData(son);
      recevoir(son.reduce((somme, v) => somme + v * v, 0) / son.length);
    }, DT * 1000);
  }
  derniereMesure = performance.now();
  garderAllume();
}

function fermerMicro() {
  clearInterval(minuterie);
  flux?.getTracks().forEach((piste) => { piste.onended = null; piste.stop(); });
  audio?.close().catch(() => {});
  verrou?.release().catch(() => {});
  flux = audio = verrou = undefined;
}

async function garderAllume() {
  try { verrou = await navigator.wakeLock.request('screen'); } catch {}
}

async function commencer(refaire) {
  fermerMicro();
  try {
    await ouvrirMicro();
  } catch (erreur) {
    fermerMicro();
    return expliquer(erreur);
  }
  detecteur = new Detecteur(reglages);
  if (reglages.ref !== null && !refaire) {
    detecteur.reprendre(reglages.ref);
    montrer('ecoute');
  } else {
    montrer('reglage');
  }
}

function expliquer(erreur) {
  let souci = 'Le micro est bloqué.';
  let solution = 'Permets le micro pour ce site dans les réglages de ton navigateur, puis réessaie.';
  if (!isSecureContext) {
    souci = 'Adresse non sécurisée.';
    solution = 'Le micro marche seulement si l’adresse commence par https.';
  } else if (erreur.name === 'NotFoundError') {
    souci = 'Aucun micro trouvé.';
    solution = 'Branche un micro, puis réessaie.';
  }
  $('souci').textContent = souci;
  $('solution').textContent = solution;
  montrer('bloque');
}

function microCoupe() {
  fermerMicro();
  $('souci').textContent = 'Le micro s’est arrêté.';
  $('solution').textContent = 'Un appel ou une autre application l’a pris. Touche le bouton pour repartir.';
  montrer('bloque');
  if (reglages.vibration && peutVibrer) navigator.vibrate(400); // la personne ne regarde pas : il faut lui dire que ça n’écoute plus
}

/* ---------- À chaque mesure, 20 fois par seconde ---------- */
const MOTS = { silence: 'Je t’écoute.', bon: 'Bon volume.', monte: 'Ça monte.' };
let motDepuis = 0;

function recevoir(puissance) {
  const maintenant = performance.now();
  derniereMesure = maintenant;
  const ecran = visible();
  if (ecran !== 'ecoute' && ecran !== 'reglage') return;

  const mesure = detecteur.ajouter(puissance);
  if (mesure.seuil === null) { // pendant le réglage, il n’y a pas encore de limite
    cible = borner(34 + (mesure.affiche + 65) * 0.9, 34, 72);
    allumerLampe(0);
    return;
  }
  cible = borner(64 + mesure.affiche - mesure.seuil, 34, 80); // à l’écran, 1 dB = 1 % de hauteur
  allumerLampe(borner((mesure.affiche - mesure.seuil + 7) / 7, 0, 1));
  if (ecran !== 'ecoute') return;

  const mot = MOTS[mesure.etat];
  if (mot !== $('etat').textContent && maintenant - motDepuis > 700) { // 0,7 s au moins : le texte ne saute pas
    $('etat').textContent = mot;
    motDepuis = maintenant;
  }
  if (mesure.alerte) avertir();
  if (!demo && maintenant - dernierToucher > 20000) document.body.classList.add('en-veille');
}

/* ---------- Le signal ---------- */
function avertir() {
  const signal = $('signal');
  signal.className = 'signal';
  void signal.offsetWidth; // relance l’animation, même si elle vient de jouer
  if (reglages.ecran !== 'rien') signal.classList.add(reglages.ecran);
  $('message').textContent = 'Un peu moins fort.';
  setTimeout(() => {
    $('message').textContent = '';
    signal.className = 'signal';
  }, 3000);
  if (reglages.vibration && peutVibrer) navigator.vibrate([200, 120, 200]);
  if (reglages.son) jouerSon();
}

function jouerSon() { // deux notes qui descendent, sans attaque brusque
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  for (const [note, retard] of [[660, 0], [495, 0.22]]) {
    const debut = audio.currentTime + 0.02 + retard;
    const son = new OscillatorNode(audio, { frequency: note });
    const volume = new GainNode(audio, { gain: 0 });
    volume.gain.setValueAtTime(0, debut);
    volume.gain.linearRampToValueAtTime(0.25, debut + 0.04);
    volume.gain.linearRampToValueAtTime(0, debut + 0.3);
    son.connect(volume).connect(audio.destination);
    son.start(debut);
    son.stop(debut + 0.32);
  }
}

/* ---------- Démo sans micro : le doigt fait monter la voix ---------- */
function lancerDemo() {
  demo = true;
  detecteur = new Detecteur(reglages);
  detecteur.reprendre(-40);
  $('consigne').textContent = 'Démo sans micro. Glisse ton doigt vers le haut pour parler plus fort.';
  $('arreter').textContent = 'Essayer le signal';
  $('refaire').hidden = true;
  $('scene').style.touchAction = 'none';
  montrer('ecoute');
  let t = 0;
  clearInterval(minuterie);
  minuterie = setInterval(() => {
    t += DT;
    const parle = doigt !== null || t % 4 < 3.1; // sans doigt : des phrases au bon volume, avec des pauses
    const niveau = doigt !== null ? detecteur.seuil + doigt - 64 + 2 : detecteur.ref;
    const syllabes = -6 * Math.abs(Math.sin(t * 12)) - Math.random() * 3 - (Math.sin(t * 5) > 0.93 ? 12 : 0);
    recevoir(10 ** ((parle ? niveau + syllabes : -70) / 10));
  }, DT * 1000);
}
const suivreDoigt = (e) => { if (demo) doigt = borner(100 * (1 - e.clientY / innerHeight), 34, 80); };
$('scene').addEventListener('pointerdown', (e) => { suivreDoigt(e); $('scene').setPointerCapture(e.pointerId); });
$('scene').addEventListener('pointermove', (e) => { if (doigt !== null) suivreDoigt(e); });
for (const fin of ['pointerup', 'pointercancel']) $('scene').addEventListener(fin, () => { doigt = null; });

/* ---------- Dessin de la mer ---------- */
function dessiner(ms) {
  requestAnimationFrame(dessiner);
  if (document.body.classList.contains('en-veille')) return; // écran sombre : on économise la pile
  const large = $('scene').clientWidth, haut = $('scene').clientHeight;
  const t = moinsDeMouvement.matches ? 0 : ms / 1000;
  hauteur += (cible - hauteur) * 0.16;
  const force = 3 + Math.max(0, hauteur - 40) * 0.16; // plus la voix monte, plus la mer s’agite
  const surface = haut * (1 - hauteur / 100);
  let crete = '';
  for (let x = -12; x <= large + 12; x += 12) {
    const y = surface + Math.sin(x / 62 + t * 1.3) * force + Math.sin(x / 29 - t * 1.9) * force * 0.4;
    crete += `${crete ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
  }
  $('crete').setAttribute('d', crete);
  $('eauForme').setAttribute('d', `${crete}L${large + 12} ${haut}L-12 ${haut}Z`);
}
requestAnimationFrame(dessiner);

/* ---------- Boutons ---------- */
$('commencer').onclick = () => commencer(false);
$('reessayer').onclick = () => commencer(false);
$('ajuster').onclick = () => commencer(true);
$('sansMicro').onclick = lancerDemo;
$('bon').onclick = () => {
  if (!detecteur.regler()) {
    $('aide').className = 'erreur';
    $('aide').textContent = 'Je n’ai pas entendu de voix. Parle quelques secondes, puis touche le bouton.';
    return;
  }
  reglages.ref = detecteur.exporter();
  sauver();
  montrer('ecoute');
};
$('arreter').onclick = () => {
  if (demo) return avertir();
  fermerMicro();
  montrer('accueil');
};
addEventListener('pointerdown', () => { dernierToucher = performance.now(); });
// « click » et non « pointerdown » : sinon, le même toucher atteint le bouton caché dessous.
$('veille').onclick = () => document.body.classList.remove('en-veille');

/* ---------- Panneau des réglages ---------- */
function ouvrirReglages() {
  $('marge').value = reglages.marge;
  for (const nom of ['attente', 'ecran']) document.querySelector(`[name=${nom}][value="${reglages[nom]}"]`).checked = true;
  $('vibration').checked = reglages.vibration && peutVibrer;
  $('son').checked = reglages.son;
  $('reglages').showModal();
}
$('ouvrir').onclick = ouvrirReglages;
$('fermer').onclick = () => $('reglages').close();
$('reglages').onclick = (e) => { if (e.target === $('reglages')) $('reglages').close(); }; // toucher à côté ferme aussi
$('marge').oninput = (e) => { reglages.marge = Number(e.target.value); sauver(); };
for (const choix of document.querySelectorAll('.choix input')) {
  choix.onchange = () => { reglages[choix.name] = choix.name === 'attente' ? Number(choix.value) : choix.value; sauver(); };
}
for (const nom of ['vibration', 'son']) $(nom).onchange = (e) => { reglages[nom] = e.target.checked; sauver(); };
$('essayer').onclick = () => { $('reglages').close(); avertir(); setTimeout(ouvrirReglages, 3100); };
$('refaire').onclick = () => { $('reglages').close(); commencer(true); };
$('annee').textContent = new Date().getFullYear();
if (!peutVibrer) {
  $('vibration').disabled = true;
  $('noteVibration').hidden = false;
  $('noteVibration').textContent = iPhone
    ? 'Sur iPhone, une page web n’a pas le droit de faire vibrer. Il faut une vraie application.'
    : 'Cet appareil ne vibre pas.';
}

/* ---------- Retour sur la page, appel reçu, micro pris ailleurs ---------- */
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !flux) return;
  audio.resume();
  garderAllume();
  derniereMesure = performance.now();
});
setInterval(() => { // plus aucune mesure depuis 4 s : le micro ne répond plus
  if (!flux || document.hidden) return;
  const vide = performance.now() - derniereMesure;
  if (vide > 4000) microCoupe();
  else if (vide > 1500) audio.resume();
}, 1000);

/* ---------- Départ ---------- */
if (document.documentElement.hasAttribute('data-demo')) {
  lancerDemo();
} else {
  montrer('accueil');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // pour ouvrir l’appli sans réseau
}
