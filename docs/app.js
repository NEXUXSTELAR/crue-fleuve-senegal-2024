// Salle de veille crue : tout est calculé ici à partir des fichiers de data/ (aucun serveur).
const $ = id => document.getElementById(id);
const C = {eau: '#0b7399', crue: '#b8452a', encre: '#1d2a30', gris: '#566268', ocre: '#b98a1a', perm: '#7fa9b5'};
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const POLICE = '"Segoe UI",system-ui,sans-serif';
const nf = n => Math.round(n).toLocaleString('fr-FR');
/** Arrondi cohérent avec l'erreur type : au plus deux chiffres significatifs d'incertitude. */
const ha = (v, se) => { const p = se > 0 ? 10 ** Math.max(0, Math.floor(Math.log10(se)) - 1) : 1; return nf(Math.round(v / p) * p); };
const jour = d => { const [, m, j] = d.split('-'); return `${+j === 1 ? '1er' : +j} ${MOIS[m - 1]}`; };
const rang = d => (Date.UTC(2023, d.slice(5, 7) - 1, d.slice(8, 10)) - Date.UTC(2023, 4, 1)) / 864e5; // jours depuis le 1er mai
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

const charge = async n => { const r = await fetch(`data/${n}.json`); if (!r.ok) throw new Error(`${n} : ${r.status}`); return r.json(); };
const manifeste = await charge('manifeste'); // liste des fichiers de résultats présents
const tente = n => manifeste.resultats.includes(n) ? charge(n) : null;
const [carte, hydro, P, passages, unites, doe, synthese] = await Promise.all(
  [charge('carte'), charge('hydro'), tente('points'), tente('passages'), tente('unites'), tente('doe'), tente('synthese')]);
const pret = !!(P && passages);
const fond = new Image(); fond.src = 'data/fond.webp';
await fond.decode().catch(() => {});

/** Liens à compléter après publication ; vide = « à paraître ». */
const LIENS = {article: '', video: ''};
const SECTEURS = {'@amont': 'Amont, de Bakel à Podor', '@delta': 'Delta et basse vallée'};
const E = {annee: '2024', k: 0, unite: P && P.amont ? '@amont' : '', comparer: false, annee2: '2022', cultures: false, joue: 0, survol: -1};

// ---------------------------------------------------------------- observations
const masques = new Map();
function bits(b64) {
  if (!masques.has(b64)) masques.set(b64, Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
  return masques.get(b64);
}
const lit = (m, i) => (m[i >> 3] >> (i & 7)) & 1;
const liste = y => (pret && passages[y]) || [];
const N = pret ? P.x.length : 0;
const nh = {};
if (pret) for (const s of P.strate) nh[s] = (nh[s] || 0) + 1;
const dansZone = i => !E.unite || (E.unite === '@amont' ? P.amont[i] > 0 : E.unite === '@delta' ? !P.amont[i] : P.unites[P.u[i]] === E.unite);
const actif = i => (!E.cultures || P.cultures[i] > 0) && dansZone(i);

/** Surface (ha) et erreur type des points retenus par `test` : estimateur stratifié (Cochran 1977). */
function surface(test) {
  const n = {};
  for (let i = 0; i < N; i++) if (test(i)) n[P.strate[i]] = (n[P.strate[i]] || 0) + 1;
  let a = 0, v = 0;
  for (const h in nh) { const A = P.strates_ha[h], p = (n[h] || 0) / nh[h]; a += A * p; v += A * A * p * (1 - p) / (nh[h] - 1); }
  return [a, Math.sqrt(v)];
}
function enEau(y, k) {
  const l = liste(y)[k];
  if (!l) return () => false;
  const m = bits(l.eau);
  return i => lit(m, i) && !P.permanent[i];
}
/** Passage de l'année y le plus proche du même jour du calendrier (au plus 8 jours d'écart), ou -1. */
function voisin(y, d) {
  let best = -1, e = 9;
  liste(y).forEach((p, k) => { const x = Math.abs(rang(p.d) - rang(d)); if (x < e) { e = x; best = k; } });
  return best;
}

// ---------------------------------------------------------------- carte
const cv = $('carte'), cx = cv.getContext('2d');
let T = {s: 1, x: 0, y: 0};
cv.style.aspectRatio = `${carte.w} / ${carte.h}`;
const formes = carte.unites.map(u => {
  const p = new Path2D();
  for (const r of u.anneaux) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); }
  return p;
});
function taille(c, ctx) {
  const d = Math.min(devicePixelRatio || 1, 2), r = c.getBoundingClientRect();
  c.width = r.width * d; c.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  return [r.width, r.height, d];
}
function dessineCarte() {
  const [w, h, d] = taille(cv, cx), s = Math.min(w / carte.w, h / carte.h);
  T = {s, x: (w - carte.w * s) / 2, y: (h - carte.h * s) / 2};
  cx.setTransform(d * s, 0, 0, d * s, d * T.x, d * T.y);
  if (fond.naturalWidth) cx.drawImage(fond, 0, 0, carte.w, carte.h);
  cx.save(); cx.beginPath(); cx.rect(0, 0, carte.w, carte.h); cx.clip(); cx.lineJoin = 'round';
  cx.lineWidth = .8 / s; cx.strokeStyle = '#a39d8b';
  for (const f of formes) cx.stroke(f);
  const l = liste(E.annee)[E.k];
  if (l) {
    const eau = bits(l.eau), k2 = E.comparer ? voisin(E.annee2, l.d) : -1, autre = k2 >= 0 ? bits(liste(E.annee2)[k2].eau) : null;
    const t = (w < 600 ? 1.8 : 2.4) / s;
    const pinceau = (coul, f) => { cx.fillStyle = coul; for (let i = 0; i < N; i++) if (f(i) && actif(i)) cx.fillRect(P.x[i] - t / 2, P.y[i] - t / 2, t, t); };
    pinceau(C.perm, i => P.permanent[i]);
    if (autre) {
      pinceau(C.eau, i => !P.permanent[i] && lit(eau, i) && lit(autre, i));
      pinceau(C.ocre, i => !P.permanent[i] && !lit(eau, i) && lit(autre, i));
      pinceau(C.crue, i => !P.permanent[i] && lit(eau, i) && !lit(autre, i));
    } else pinceau(C.eau, i => !P.permanent[i] && lit(eau, i));
  }
  formes.forEach((f, i) => {
    const sel = carte.unites[i].nom === E.unite;
    if (sel || i === E.survol) { cx.lineWidth = (sel ? 3 : 1.8) / s; cx.strokeStyle = C.encre; cx.stroke(f); }
  });
  cx.restore(); cx.setTransform(d, 0, 0, d, 0, 0);
  cx.font = `600 13px ${POLICE}`; cx.lineJoin = 'round';
  for (const v of carte.villes) {
    const x = T.x + v.x * s, y = T.y + v.y * s, g = x > w - 80, dx = g ? -8 : 8;
    cx.beginPath(); cx.arc(x, y, 4, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 1.5; cx.strokeStyle = C.encre; cx.stroke();
    cx.textAlign = g ? 'right' : 'left'; cx.lineWidth = 3.5; cx.strokeStyle = '#fffdf8'; cx.strokeText(v.nom, x + dx, y + 4);
    cx.fillStyle = C.encre; cx.fillText(v.nom, x + dx, y + 4);
  }
  const xe = w * .72; // au centre-droit, là où la carte est vide
  const pxKm = 1000 / carte.m_par_px * s, km = [5, 10, 20, 50, 100].filter(k => k * pxKm < w * .2).pop() || 5, L = km * pxKm;
  cx.strokeStyle = C.encre; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(xe - L, h - 14); cx.lineTo(xe, h - 14); cx.stroke();
  cx.font = `12px ${POLICE}`; cx.textAlign = 'right'; cx.fillStyle = C.encre; cx.fillText(`${km} km · nord en haut`, xe, h - 20);
}
function uniteSous(ev) {
  const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left - T.x) / T.s, y = (ev.clientY - r.top - T.y) / T.s;
  if (x < 0 || y < 0 || x > carte.w || y > carte.h) return -1;
  cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0);
  const i = formes.findIndex(f => cx.isPointInPath(f, x, y));
  cx.restore();
  return i;
}
const connue = n => !pret || P.unites.includes(n);
cv.addEventListener('pointermove', e => {
  const i = uniteSous(e), b = $('bulle'), r = cv.getBoundingClientRect();
  if (i !== E.survol) { E.survol = i; dessineCarte(); }
  b.hidden = i < 0;
  if (i < 0) return;
  const u = carte.unites[i];
  b.textContent = `${u.nom} · ${u.pays === 'SEN' ? 'Sénégal' : 'Mauritanie'}${connue(u.nom) ? '' : ' (hors zone étudiée)'}`;
  b.style.left = Math.min(e.clientX - r.left + 14, r.width - 200) + 'px'; b.style.top = e.clientY - r.top + 14 + 'px';
});
cv.addEventListener('pointerleave', () => { E.survol = -1; $('bulle').hidden = true; dessineCarte(); });
cv.addEventListener('click', e => { const i = uniteSous(e), n = i < 0 ? '' : carte.unites[i].nom; E.unite = n === E.unite || !connue(n) ? '@amont' : n; tout(); });

// ---------------------------------------------------------------- hydrogramme = curseur temporel
const hv = $('hydro'), hx = hv.getContext('2d'), M = {g: 52, d: 10, h: 12, b: 22};
const maxQ = Math.max(...Object.values(hydro.annees).flat().filter(v => v != null));
const jx = (j, w) => M.g + j / 244 * (w - M.g - M.d);
function dessineHydro() {
  const [w, h] = taille(hv, hx), y = v => h - M.b - v / maxQ * (h - M.h - M.b);
  hx.font = `12px ${POLICE}`; hx.strokeStyle = '#ddd8ca'; hx.fillStyle = C.gris; hx.lineWidth = 1; hx.textAlign = 'right';
  for (const v of [0, 4000, 8000]) if (v <= maxQ) { hx.beginPath(); hx.moveTo(M.g, y(v)); hx.lineTo(w - M.d, y(v)); hx.stroke(); hx.fillText(nf(v), M.g - 7, y(v) + 4); }
  hx.textAlign = 'left';
  ['mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'].forEach((m, i) => hx.fillText(m, jx([0, 31, 61, 92, 123, 153, 184, 214][i], w) + 2, h - 6));
  const ligne = (q, c, e) => {
    let haut = false; hx.beginPath();
    q.forEach((v, j) => { if (v == null) { haut = false; return; } if (haut) hx.lineTo(jx(j, w), y(v)); else hx.moveTo(jx(j, w), y(v)); haut = true; });
    hx.strokeStyle = c; hx.lineWidth = e; hx.stroke();
  };
  for (const a in hydro.annees) if (a !== E.annee) ligne(hydro.annees[a], '#cbc6b7', 1);
  if (E.comparer && E.annee2 !== E.annee) ligne(hydro.annees[E.annee2], C.ocre, 2);
  ligne(hydro.annees[E.annee], E.annee === '2024' ? C.crue : C.eau, 2.4);
  liste(E.annee).forEach((p, k) => {
    const x = jx(rang(p.d), w), on = k === E.k;
    hx.fillStyle = on ? C.encre : '#8d8a7e';
    hx.fillRect(x - (on ? 1.5 : 1), on ? M.h - 8 : h - M.b - 6, on ? 3 : 2, on ? h - M.b - M.h + 8 : 6);
  });
}
function choisit(k) { const n = liste(E.annee).length; if (n) { E.k = Math.max(0, Math.min(n - 1, k)); tout(); } }
function pointe(e) {
  const r = hv.getBoundingClientRect(), x = e.clientX - r.left, l = liste(E.annee);
  if (!l.length) return;
  const ecart = k => Math.abs(jx(rang(l[k].d), r.width) - x);
  const b = l.reduce((m, _, k) => ecart(k) < ecart(m) ? k : m, 0);
  if (b !== E.k) choisit(b);
}
hv.addEventListener('pointerdown', e => { arrete(); hv.setPointerCapture(e.pointerId); pointe(e); });
hv.addEventListener('pointermove', e => { if (e.buttons) pointe(e); });
hv.addEventListener('keydown', e => { const d = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (d) { e.preventDefault(); arrete(); choisit(E.k + d); } });
function arrete() { clearInterval(E.joue); E.joue = 0; $('jouer').textContent = 'Rejouer la crue'; $('jouer').setAttribute('aria-pressed', 'false'); }
$('jouer').onclick = () => {
  if (E.joue) return arrete();
  if (E.k >= liste(E.annee).length - 1) E.k = 0;
  $('jouer').textContent = 'Arrêter'; $('jouer').setAttribute('aria-pressed', 'true');
  E.joue = setInterval(() => { if (E.k >= liste(E.annee).length - 1) arrete(); else choisit(E.k + 1); }, calme ? 1600 : 800);
  tout();
};
$('avant').onclick = () => { arrete(); choisit(E.k - 1); };
$('apres').onclick = () => { arrete(); choisit(E.k + 1); };

// ---------------------------------------------------------------- inspecteur
const rangee = (t, v) => `<dt>${t}</dt><dd>${v}</dd>`;
const pm = ([a, s]) => `${ha(a, s)} ± ${ha(1.96 * s, s)} ha`;
function inspecte() {
  $('i-titre').textContent = SECTEURS[E.unite] || E.unite || (carte.zone === 'pilote' ? 'Toute la zone de Matam' : 'Toute la vallée');
  $('choix-unite').value = E.unite;
  const l = liste(E.annee)[E.k];
  if (!l) { $('i-corps').innerHTML = '<p class="note">Surfaces en attente des mesures satellite.</p>'; return; }
  const f = enEau(E.annee, E.k), tot = surface(i => dansZone(i) && f(i)), cul = surface(i => dansZone(i) && f(i) && P.cultures[i] > 0);
  const k2 = voisin(E.annee2, l.d), n = P.u.filter((_, i) => dansZone(i)).length;
  let h = `<p class="gros">${ha(...tot)} <small>hectares en eau le ${jour(l.d)} ${E.annee}</small></p><dl>` +
    rangee('Marge à 95 %', `± ${ha(1.96 * tot[1], tot[1])} ha`) + rangee('Dont terres cultivées*', pm(cul));
  if (k2 >= 0 && E.annee2 !== E.annee) { const g = enEau(E.annee2, k2); h += rangee(`Le ${jour(liste(E.annee2)[k2].d)} ${E.annee2}`, pm(surface(i => dansZone(i) && g(i)))); }
  const u = unites && unites.find(x => x.unite_locale === E.unite);
  if (u) h += rangee(u.secteur === 'delta' ? 'Cultures, eau inhabituelle 2024' : 'Cultures, crue anormale 2024', pm([u.excess_crop_ha, u.excess_crop_se])) + rangee('Selon la méthode', `${nf(u.doe_p05)} à ${nf(u.doe_p95)} ha`);
  if (u && u.secteur === 'delta') h += '</dl><p class="note">Delta et basse vallée endigués : cette eau est surtout la mise en eau des rizières irriguées, pas la crue. Elle n’entre pas dans le bilan de crue.</p><dl>';
  const sec = synthese && synthese[E.unite.slice(1)];
  if (sec) h += '</dl><p class="retenir">' + (E.unite === '@amont'
    ? `Au pic de 2024, <strong>${nf(sec.exces_ha)} ha</strong> (± ${nf(sec.marge_ha)}) étaient sous l’eau <strong>au-delà d’une crue habituelle</strong>, pendant ${sec.duree_j} jours en médiane.`
    : `Au pic de 2024, ${nf(sec.exces_ha)} ha (± ${nf(sec.marge_ha)}) d’eau inhabituelle : surtout la mise en eau des rizières irriguées, pas la crue.`) + '</p><dl>';
  h += rangee('Points observés', nf(n)) + '</dl><p class="note">Hors eau permanente. * Selon au moins une des deux cartes de cultures.</p>';
  if (n < 100) h += '<p class="note">Peu de points ici : le chiffre est indicatif.</p>';
  if (unites) {
    const top = unites.filter(x => x.secteur === 'amont' && x.unite_locale !== 'hors unité').sort((a, b) => b.excess_ha - a.excess_ha).slice(0, 6), mx = top[0].excess_ha;
    h += '<h3>Où la crue 2024 a le plus débordé</h3><p class="note">Hectares au-delà d’une crue habituelle, en amont. Cliquez pour voir la zone.</p><ol class="rang">' +
      top.map(x => `<li><button type="button" data-u="${x.unite_locale}" aria-pressed="${x.unite_locale === E.unite}"><span>${({Kaedi: 'Kaédi', Boghe: 'Boghé'})[x.unite_locale] || x.unite_locale} <small>${x.iso3 === 'SEN' ? 'Sénégal' : 'Mauritanie'}</small></span><b>${nf(Math.round(x.excess_ha / 100) * 100)}</b><i style="width:${x.excess_ha / mx * 100}%"></i></button></li>`).join('') + '</ol>';
  }
  $('i-corps').innerHTML = h;
}
$('i-corps').onclick = e => { const b = e.target.closest('[data-u]'); if (b) { E.unite = b.dataset.u === E.unite ? '@amont' : b.dataset.u; tout(); } };

// ---------------------------------------------------------------- simulateur (plan d'expériences)
const LIB = {
  filter: ['Filtre du bruit radar', {none: 'aucun', boxcar3: 'moyenne 3 × 3', lee5: 'Lee 5 × 5'}],
  classifier: ['Façon de reconnaître l\'eau', {otsu_global_VV: 'seuil d\'Otsu, VV', otsu_global_VH: 'seuil d\'Otsu, VH', otsu_nearwater_VV: 'Otsu près de l\'eau, VV',
    otsu_nearwater_VH: 'Otsu près de l\'eau, VH', ki_nearwater_VV: 'erreur minimale, VV', gmm: 'mélange de gaussiennes', bayes_rem: 'bayésien + hauteur',
    change: 'changement + hauteur', anchored: 'ancré sur l\'eau connue', anchored_change: 'ancré + saison sèche'}],
  temporal: ['Suivi dans le temps', {raw: 'chaque passage seul', hmm: 'passages reliés'}],
  event_window: ['Période comptée', {pic: 'pic de crue', saison: 'toute la saison'}],
  rem_max_m: ['Hauteur maximale au-dessus du fleuve', v => `${v} m`],
  freq_threshold: ['Crue « normale » si en eau au moins', v => `${Math.round(v * 100)} % des années`],
  reference: ['Années de référence', {'2017-2023_sans_2022': '2017-2023 sans 2022', '2017-2023_avec_2022': '2017-2023 avec 2022'}],
  crop_map: ['Carte des cultures', {worldcover2021: 'ESA WorldCover 2021', iolulc2023: 'Esri LULC 2023', majorite: 'les deux cartes d\'accord', union: 'au moins une carte'}],
};
const nomNiveau = (f, v) => typeof LIB[f][1] === 'function' ? LIB[f][1](v) : LIB[f][1][v] || v;
let redessineSim = () => {};
function simule() {
  const boite = $('s-corps');
  if (!doe) { boite.innerHTML = '<p class="note">Simulateur en attente des calculs de l\'étude.</p>'; return; }
  const F = Object.keys(doe.facteurs), poids = Object.fromEntries(doe.sobol.map(x => [x.factor, x.ST]));
  const retenu = Object.fromEntries(F.map(f => [f, Math.max(0, doe.facteurs[f].indexOf(doe.retenue[f] ?? 'majorite'))]));
  let reg = {...retenu};
  const tri = [...doe.exces_cultures_ha].sort((a, b) => a - b);
  boite.innerHTML = '<div class="s-res"><p class="gros" id="s-val"></p><p class="note" id="s-txt"></p><canvas id="s-g" role="img"></canvas></div><div class="s-reg"><div class="reglages">' +
    [...F].sort((a, b) => (poids[b] || 0) - (poids[a] || 0)).map(f => `<label>${LIB[f][0]}<select data-f="${f}">${doe.facteurs[f].map((v, i) => `<option value="${i}">${nomNiveau(f, v)}</option>`).join('')}</select></label>`).join('') +
    '</div><p class="note">Réglages classés du plus influent au moins influent.</p><button type="button" id="s-ret">Revenir au réglage retenu</button></div>';
  const listes = boite.querySelectorAll('select');
  const maj = () => {
    listes.forEach(x => { x.value = reg[x.dataset.f]; });
    const i = F.reduce((a, f) => a * doe.facteurs[f].length + reg[f], 0), v = doe.exces_cultures_ha[i], e = doe.et[i];
    const q = tri.filter(x => x < v).length / tri.length;
    $('s-val').innerHTML = doe.perimetre === 'amont'
      ? `${ha(v)} <small>hectares cultivés touchés en amont, de Bakel à Podor (estimation basse)</small>`
      : `${ha(v, e)} <small>hectares cultivés touchés (± ${ha(1.96 * e, e)})</small>`;
    $('s-txt').textContent = `Plus haut que ${Math.round(q * 100)} % des ${nf(tri.length)} combinaisons.` + (doe.f1[i] != null ? ` Accord avec Sentinel-2 : F1 = ${doe.f1[i].toLocaleString('fr-FR')}.` : '');
    const c = $('s-g'), g = c.getContext('2d'), [w] = taille(c, g), mx = Math.max(17000, tri[tri.length - 1]);
    const X = t => 6 + Math.sqrt(t / mx) * (w - 12), nb = 44, n = new Array(nb).fill(0), pas = (w - 12) / nb;
    tri.forEach(t => { n[Math.min(nb - 1, Math.floor(Math.sqrt(t / mx) * nb))]++; });
    const m = Math.max(...n);
    g.fillStyle = '#b3c5c6'; n.forEach((k, j) => g.fillRect(6 + j * pas, 92 - k / m * 74, pas - 1.5, k / m * 74));
    g.strokeStyle = C.gris; g.lineWidth = 1; g.beginPath(); g.moveTo(6, 92); g.lineTo(w - 6, 92); g.stroke();
    g.font = `11.5px ${POLICE}`; g.fillStyle = C.gris;
    for (const t of [0, 1000, 5000, 16000]) if (t <= mx) { g.textAlign = t ? 'center' : 'left'; g.fillText(nf(t), X(t), 106); }
    g.fillStyle = C.crue; g.fillRect(X(v) - 1.5, 10, 3, 82);
    g.textAlign = 'left'; g.fillStyle = C.encre; g.fillText('Bilans publiés (périmètres différents), en hectares', 6, 128);
    g.strokeStyle = C.encre; g.lineWidth = 1.5;
    doe.officiels.forEach(o => { g.beginPath(); g.arc(X(o.hectares), 144, 5, 0, 7); if (o.statut_verification.startsWith('vérifié')) g.fill(); else g.stroke(); });
    g.fillStyle = C.gris; g.fillText('rond plein : source vérifiée · rond vide : chiffre de presse', 6, 168);
    c.setAttribute('aria-label', `Répartition des résultats ; réglage actuel ${nf(v)} hectares`);
  };
  listes.forEach(x => { x.onchange = () => { reg[x.dataset.f] = +x.value; maj(); }; });
  $('s-ret').onclick = () => { reg = {...retenu}; maj(); };
  redessineSim = maj;
  maj();
}

// ---------------------------------------------------------------- commandes
const ans = Object.keys(hydro.annees);
$('annees').innerHTML = ans.map(a => `<button type="button" data-a="${a}">${a}</button>`).join('');
$('annees').onclick = e => {
  const a = e.target.dataset.a;
  if (!a) return;
  const l = liste(E.annee)[E.k];
  arrete(); E.annee = a;
  if (l) E.k = Math.max(0, voisin(a, l.d));
  tout();
};
$('annee2').innerHTML = ans.map(a => `<option${a === E.annee2 ? ' selected' : ''}>${a}</option>`).join('');
$('annee2').onchange = e => { E.annee2 = e.target.value; tout(); };
$('comparer').onchange = e => { E.comparer = e.target.checked; tout(); };
$('cultures').onchange = e => { E.cultures = e.target.checked; tout(); };
const noms = [...new Set(carte.unites.map(u => u.nom))].filter(connue).sort((a, b) => a.localeCompare(b, 'fr'));
if (pret && P.amont) for (const s in SECTEURS) $('choix-unite').add(new Option(SECTEURS[s], s), 0 + Object.keys(SECTEURS).indexOf(s));
for (const n of noms) $('choix-unite').add(new Option(n, n));
$('choix-unite').onchange = e => { E.unite = e.target.value; tout(); };
$('csv').onclick = e => {
  e.preventDefault();
  const L = [];
  if (pret) {
    L.push('zone,date,hectares_en_eau,erreur_type_ha,hectares_cultives_en_eau,erreur_type_cultures_ha');
    for (const a of ans) liste(a).forEach((p, k) => {
      const f = enEau(a, k), s = surface(i => dansZone(i) && f(i)), c = surface(i => dansZone(i) && f(i) && P.cultures[i] > 0);
      L.push(`"${SECTEURS[E.unite] || E.unite || 'toute la zone'}",${p.d},${[...s, ...c].map(Math.round).join(',')}`);
    });
  } else {
    L.push(`date,debit_modelise_${hydro.station}_m3s`);
    for (const a of ans) hydro.annees[a].forEach((v, j) => { if (v != null) L.push(`${new Date(Date.UTC(a, 4, 1 + j)).toISOString().slice(0, 10)},${v}`); });
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + L.join('\n')], {type: 'text/csv'}));
  a.download = pret ? 's01_surfaces_en_eau.csv' : 's01_debits_glofas.csv';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ---------------------------------------------------------------- affichage
// la phrase-résultat porte sur l'amont (Bakel-Podor) : dans le delta endigué, l'eau est surtout celle des rizières irriguées
const enAmont = i => !P.amont || P.amont[i] > 0;
function passageMax(y) { let b = 0, m = -1; liste(y).forEach((_, k) => { const f = enEau(y, k), s = surface(i => enAmont(i) && f(i))[0]; if (s > m) { m = s; b = k; } }); return b; }
function phrase() {
  const l = liste('2024');
  if (!l.length) {
    const q = hydro.annees['2024'], j = q.indexOf(Math.max(...q));
    return `En 2024, le modèle place le pic de la crue à ${hydro.station} le ${jour(new Date(Date.UTC(2024, 4, 1 + j)).toISOString().slice(0, 10))}.`;
  }
  const k = passageMax('2024'), f = enEau('2024', k), s = surface(i => enAmont(i) && f(i));
  return `Le ${jour(l[k].d)} 2024, de Bakel à Podor, environ ${nf(Math.round(s[0] / 1000) * 1000)} hectares étaient sous l'eau : le plus haut depuis 2017.`;
}
const puce = (c, t) => `<li><i style="background:${c}"></i>${t}</li>`;
function tout() {
  const l = liste(E.annee), p = l[E.k];
  document.querySelectorAll('#annees button').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === E.annee));
  $('date').textContent = p ? `${jour(p.d)} ${E.annee}` : `Saison ${E.annee}`;
  hv.setAttribute('aria-valuemax', Math.max(0, l.length - 1)); hv.setAttribute('aria-valuenow', E.k); hv.setAttribute('aria-valuetext', $('date').textContent);
  for (const b of ['jouer', 'avant', 'apres']) $(b).disabled = !l.length;
  $('cultures').disabled = !pret; $('attente').hidden = pret;
  $('legende').innerHTML = !pret ? '' : (E.comparer
    ? puce(C.crue, `en eau en ${E.annee} seulement`) + puce(C.eau, 'en eau les deux années') + puce(C.ocre, `en eau en ${E.annee2} seulement`)
    : puce(C.eau, 'point observé en eau')) + puce(C.perm, 'eau permanente');
  dessineCarte(); dessineHydro(); inspecte();
}
if (pret) E.k = passageMax('2024');
$('lieu').textContent = carte.zone === 'pilote' ? 'Vallée du fleuve Sénégal · zone pilote de Matam' : 'Vallée du fleuve Sénégal · de Bakel à Saint-Louis';
$('phrase').textContent = phrase();
$('liens').innerHTML = [['article', 'Lire l’article'], ['video', 'Voir la vidéo']].map(([k, t]) => LIENS[k] ? `<a href="${LIENS[k]}" target="_blank" rel="noopener">${t}</a>` : '').filter(Boolean).join(' · ') || 'Article et vidéo : à paraître';
$('note-hydro').textContent = `Débit à ${hydro.station} en m³/s, simulé (GloFAS). En gris : les autres années.` + (pret ? ' Petits traits : passages du radar. Glissez pour changer de date.' : '');
simule(); tout();
let rz;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { dessineCarte(); dessineHydro(); redessineSim(); }); });
document.body.dataset.pret = '1';
