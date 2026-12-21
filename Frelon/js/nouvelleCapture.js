import { supabase } from '../../js/supabase.js';
import { initUserBar } from '../../js/auth.js';

const { session, profil } = await initUserBar({ elementId: 'userBar' });

if (!session) {
  window.location.href = '/login.html';
  const form = document.getElementById('captureForm');
  if (form) form.style.display = 'none';
}

let postes = [];
let appats = [];

if (session) {
  const [{ data: p }, { data: a }] = await Promise.all([
    supabase.from('postes_pieges')
      .select('*')
      .eq('user_id', session.user.id)
      .eq('actif', true)
      .order('nom'),
    supabase.from('appats')
      .select('*')
      .eq('user_id', session.user.id)
      .order('nom')
  ]);

  postes = (p || []).filter((poste) => !poste.tiers);
  appats = a || [];
}

function remplirSelectPoste() {
  const sel = document.getElementById('selectPoste');
  const hint = document.getElementById('hintPasDePoste');

  if (!sel) return;

  sel.innerHTML = '';

  if (!postes.length) {
    sel.innerHTML = '<option value="" selected disabled>— aucun poste actif —</option>';
    sel.disabled = true;
    if (hint) hint.style.display = 'block';
    mettreAJourMethodePoste();
    return;
  }

  if (hint) hint.style.display = 'none';
  sel.disabled = false;

  const optVide = document.createElement('option');
  optVide.value = '';
  optVide.textContent = '— choisir un poste —';
  optVide.disabled = true;
  sel.appendChild(optVide);

  postes.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.nom;
    sel.appendChild(opt);
  });

  const posteDefaut = postes.find((p) => p.defaut);
  if (posteDefaut) {
    sel.value = posteDefaut.id;
  }

  mettreAJourMethodePoste();
}

function remplirSelectAppat(appat_id_defaut) {
  const sel = document.getElementById('appat');
  if (!sel) return;

  sel.innerHTML = '';

  const sucres = appats.filter((a) => a.type !== 'proteine');
  const proteines = appats.filter((a) => a.type === 'proteine');

  function ajouterGroupe(label, liste) {
    if (!liste.length) return;
    const grp = document.createElement('optgroup');
    grp.label = label;
    liste.forEach((a) => {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.nom;
      if (a.id === appat_id_defaut) opt.selected = true;
      grp.appendChild(opt);
    });
    sel.appendChild(grp);
  }

  ajouterGroupe('🍯 Sucrés', sucres);
  ajouterGroupe('🥩 Protéinés', proteines);

  if (!sel.options.length) {
    sel.innerHTML = '<option value="">— aucun appât configuré —</option>';
  } else if (!sel.value) {
    const premierAppat = appats.find((a) => a.id === appat_id_defaut) || appats[0];
    if (premierAppat) sel.value = premierAppat.id;
  }

  mettreAJourFicheRecette();
}

function mettreAJourFicheRecette() {
  const sel = document.getElementById('appat');
  const appId = sel.value;
  const appat = appats.find((a) => a.id === appId);

  const badge = document.getElementById('badgeTypeAppat');
  const fiche = document.getElementById('ficheRecette');
  const texte = document.getElementById('ficheRecetteTexte');

  if (appat) {
    badge.innerHTML = appat.type === 'proteine'
      ? '<span class="badge-appat-type badge-proteine">🥩 Protéiné</span>'
      : '<span class="badge-appat-type badge-sucre">🍯 Sucré</span>';

    if (appat.recette?.trim()) {
      texte.textContent = appat.recette;
      fiche.classList.add('visible');
    } else {
      fiche.classList.remove('visible');
    }
  } else {
    badge.innerHTML = '';
    fiche.classList.remove('visible');
  }
}

const selectPoste = document.getElementById('selectPoste');
remplirSelectPoste();
remplirSelectAppat(appats.find((a) => a.defaut)?.id);

selectPoste.addEventListener('change', () => {
  mettreAJourMethodePoste();
  mettreAJourAffichagePiege();
  mettreAJourAffichageDuree();
});
document.getElementById('appat').addEventListener('change', mettreAJourFicheRecette);

const selectMethode = document.getElementById('methode');
const detailsPiege = document.getElementById('detailsPiege');
const dureeBlock = document.getElementById('dureeBlock');
const chronoDisplay = document.getElementById('chrono');
const dureeInput = document.getElementById('duree_capture');
const startButton = document.getElementById('startChrono');
const stopButton = document.getElementById('stopChrono');
const resetButton = document.getElementById('resetChrono');

let chronoInterval = null;
let secondes = 0;
let chronoEnCours = false;

function mettreAJourMethodePoste() {
  const methode = document.getElementById('methode');
  const hint = document.getElementById('hintPasDeMethode');
  const poste = postes.find((element) => element.id === selectPoste.value);
  const methodes = Array.isArray(poste?.methodes_piegeage)
    ? poste.methodes_piegeage.filter((element) => element && typeof element.nom === 'string' && element.nom.trim())
    : [];

  methode.innerHTML = '';
  const optionVide = document.createElement('option');
  optionVide.value = '';
  optionVide.disabled = true;
  optionVide.textContent = poste ? '— choisir une méthode —' : '— choisir d’abord un poste —';
  methode.appendChild(optionVide);

  methodes.forEach((element) => {
    const option = document.createElement('option');
    option.value = element.nom.trim();
    option.textContent = option.value;
    methode.appendChild(option);
  });

  methode.disabled = methodes.length === 0;
  if (hint) hint.style.display = poste && methodes.length === 0 ? 'block' : 'none';

  const methodeDefaut = methodes.find((element) => element.defaut) || methodes[0];
  methode.value = methodeDefaut?.nom.trim() || '';
}

function mettreAJourAffichagePiege() {
  detailsPiege.style.display = selectMethode.value === 'Piège' ? 'block' : 'none';
}

function mettreAJourAffichageDuree() {
  const estRaquette = selectMethode.value === 'Raquette électrique';
  dureeBlock.style.display = estRaquette ? 'block' : 'none';

  if (!estRaquette) {
    clearInterval(chronoInterval);
    chronoInterval = null;
    chronoEnCours = false;
    secondes = 0;
    afficherChrono();
    startButton.disabled = false;
    stopButton.disabled = true;

    document.getElementById('meteo_temp').value = '';
    document.getElementById('meteo_conditions').value = 'ensoleillé';
    document.getElementById('meteoIcone').textContent = '—';
    document.getElementById('meteoTexte').textContent = '—';
    document.getElementById('meteoEdit').style.display = 'none';
  } else {
    recupererMeteo();
  }
}

selectMethode.addEventListener('change', () => {
  mettreAJourAffichagePiege();
  mettreAJourAffichageDuree();
});

mettreAJourMethodePoste();
mettreAJourAffichagePiege();
mettreAJourAffichageDuree();

function formatDuree(s) {
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function parseDuree(v) {
  const raw = String(v || '').trim();
  if (!raw) return null;
  const parts = raw.split(':').map((p) => p.trim());

  if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (Number.isInteger(m) && m >= 0 && Number.isInteger(s) && s >= 0 && s < 60) return m * 60 + s;
  }

  if (parts.length === 1) {
    const s = Number(parts[0]);
    if (Number.isInteger(s) && s >= 0) return s;
  }

  return null;
}

function afficherChrono() {
  chronoDisplay.textContent = formatDuree(secondes);
  dureeInput.value = formatDuree(secondes);
   resetButton.disabled = secondes === 0;
}

startButton.addEventListener('click', () => {
  if (chronoEnCours) return;
  chronoEnCours = true;
  startButton.disabled = true;
  stopButton.disabled = false;
  chronoInterval = setInterval(() => {
    secondes += 1;
    afficherChrono();
  }, 1000);
});

stopButton.addEventListener('click', () => {
  clearInterval(chronoInterval);
  chronoInterval = null;
  chronoEnCours = false;
  startButton.disabled = false;
  stopButton.disabled = true;

  const p = parseDuree(dureeInput.value);
  if (p !== null) {
    secondes = p;
    afficherChrono();
  }
});

resetButton.addEventListener('click', () => {
  clearInterval(chronoInterval);
  chronoInterval = null;
  chronoEnCours = false;
  secondes = 0;
  afficherChrono();
  startButton.disabled = false;
  stopButton.disabled = true;
});

dureeInput.addEventListener('change', () => {
  const p = parseDuree(dureeInput.value);
  if (p !== null) {
    secondes = p;
    afficherChrono();
  } else {
    dureeInput.value = formatDuree(secondes);
  }
});

function initialiserValeursParDefaut() {
  const now = new Date();
  const dateLocale = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  document.getElementById('date_capture').value = dateLocale;
  document.getElementById('heure_capture').value = now.toTimeString().substring(0, 5);
}

initialiserValeursParDefaut();

const compteursCapture = {
  nombre: 0,
  vv_fondatrices: 0,
  vv_ouvrieres: 0,
  vv_indetermines: 0,
  nombre_europeen: 0,
  nombre_autres: 0
};
let detailsAsiatiquesOuvertsManuellement = false;

function totalAsiatique() {
  return document.getElementById('asianDetailed').hidden
    ? compteursCapture.nombre
    : compteursCapture.vv_fondatrices + compteursCapture.vv_ouvrieres + compteursCapture.vv_indetermines;
}

function actualiserCompteursCapture() {
  document.getElementById('vvFondatricesCount').value = compteursCapture.vv_fondatrices;
  document.getElementById('vvOuvrieresCount').value = compteursCapture.vv_ouvrieres;
  document.getElementById('vvIndeterminesCount').value = compteursCapture.vv_indetermines;
  document.getElementById('nombreSimpleCount').value = compteursCapture.nombre;
  document.getElementById('nombreTotalAsian').textContent = totalAsiatique();
  document.getElementById('nombreEuropeenCount').value = compteursCapture.nombre_europeen;
  document.getElementById('nombreAutresCount').value = compteursCapture.nombre_autres;

  document.querySelectorAll('.capture-counter-button[data-counter]').forEach((button) => {
    const compteur = button.dataset.counter;
    const minimumSimple = compteursCapture.vv_fondatrices + compteursCapture.vv_ouvrieres;
    button.disabled = button.dataset.change === '-1' && (
      compteur === 'nombre'
        ? compteursCapture.nombre <= minimumSimple
        : compteursCapture[compteur] === 0
    );
  });

  document.getElementById('captureProtocolAlert').hidden = compteursCapture.nombre_europeen <= totalAsiatique();
}

function afficherDetailsAsiatiques(ouverts, choixManuel = false) {
  const details = document.getElementById('asianDetailed');
  const simple = document.getElementById('asianSimple');
  const toggle = document.getElementById('toggleAsianDetails');

  if (ouverts && details.hidden) {
    compteursCapture.vv_indetermines = Math.max(
      0,
      compteursCapture.nombre - compteursCapture.vv_fondatrices - compteursCapture.vv_ouvrieres
    );
    compteursCapture.nombre = compteursCapture.vv_fondatrices + compteursCapture.vv_ouvrieres + compteursCapture.vv_indetermines;
  } else if (!ouverts && !details.hidden) {
    compteursCapture.nombre = totalAsiatique();
  }

  details.hidden = !ouverts;
  simple.hidden = ouverts;
  toggle.setAttribute('aria-expanded', String(ouverts));
  toggle.textContent = ouverts ? 'Utiliser un compteur simple' : 'Distinguer reines et ouvrières';
  if (choixManuel) detailsAsiatiquesOuvertsManuellement = true;
  actualiserCompteursCapture();
}

function actualiserPeriodeCapture() {
  const valeurDate = document.getElementById('date_capture').value;
  const mois = valeurDate ? Number(valeurDate.split('-')[1]) : new Date().getMonth() + 1;
  const note = document.getElementById('captureSeasonNote');

  if (mois >= 2 && mois <= 4) {
    note.textContent = 'Piégeage de printemps : vérifiez chaque taille (seuils MNHN, 2017).';
    if (!detailsAsiatiquesOuvertsManuellement) afficherDetailsAsiatiques(true);
  } else if (mois === 5 || mois === 6) {
    note.textContent = 'Les premières ouvrières arrivent, vérifiez la taille.';
    if (!detailsAsiatiquesOuvertsManuellement) afficherDetailsAsiatiques(true);
  } else if (mois >= 9 && mois <= 11) {
    note.textContent = 'À l’automne, les futures reines sont difficiles à reconnaître à l’œil : un compteur simple est proposé.';
    if (!detailsAsiatiquesOuvertsManuellement) afficherDetailsAsiatiques(false);
  } else {
    note.textContent = 'En dehors du printemps, un compteur simple est proposé. Vous pouvez distinguer les castes si vous le souhaitez.';
    if (!detailsAsiatiquesOuvertsManuellement) afficherDetailsAsiatiques(false);
  }
}

document.getElementById('toggleAsianDetails').addEventListener('click', () => {
  afficherDetailsAsiatiques(document.getElementById('asianDetailed').hidden, true);
});

document.querySelectorAll('.capture-counter-button[data-counter]').forEach((button) => {
  button.addEventListener('click', () => {
    const nomCompteur = button.dataset.counter;
    const variation = Number(button.dataset.change);
    if (nomCompteur === 'nombre') {
      compteursCapture.nombre = Math.max(
        compteursCapture.vv_fondatrices + compteursCapture.vv_ouvrieres,
        compteursCapture.nombre + variation
      );
      compteursCapture.vv_indetermines = compteursCapture.nombre - compteursCapture.vv_fondatrices - compteursCapture.vv_ouvrieres;
    } else {
      compteursCapture[nomCompteur] = Math.max(0, compteursCapture[nomCompteur] + variation);
    }
    actualiserCompteursCapture();
  });
});

document.querySelectorAll('.capture-counter-input[data-counter]').forEach((input) => {
  function mettreAJourCompteurSaisi() {
    if (input.value === '') return;

    const valeur = Number(input.value);
    if (!Number.isSafeInteger(valeur) || valeur < 0) {
      actualiserCompteursCapture();
      return;
    }

    const nomCompteur = input.dataset.counter;
    if (nomCompteur === 'nombre') {
      compteursCapture.nombre = Math.max(
        compteursCapture.vv_fondatrices + compteursCapture.vv_ouvrieres,
        valeur
      );
      compteursCapture.vv_indetermines = compteursCapture.nombre - compteursCapture.vv_fondatrices - compteursCapture.vv_ouvrieres;
    } else {
      compteursCapture[nomCompteur] = valeur;
    }

    actualiserCompteursCapture();
  }

  input.addEventListener('input', mettreAJourCompteurSaisi);
  input.addEventListener('change', () => {
    if (input.value === '') input.value = compteursCapture[input.dataset.counter];
    else mettreAJourCompteurSaisi();
  });
});

document.getElementById('date_capture').addEventListener('change', () => {
  detailsAsiatiquesOuvertsManuellement = false;
  actualiserPeriodeCapture();
});

actualiserPeriodeCapture();

document.getElementById('captureForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const posteId = selectPoste.value || null;
  const methodeChoisie = selectMethode.value;

  if (!posteId || !methodeChoisie) {
    alert('Sélectionnez un poste puis une méthode de piégeage.');
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Enregistrement…';

  const estPiege = methodeChoisie === 'Piège';
  const estRaquette = methodeChoisie === 'Raquette électrique';
  const appatId = estPiege ? (document.getElementById('appat').value || null) : null;

  if (!estRaquette) {
    secondes = 0;
  }

  let notes = document.getElementById('notes').value;
  if (estPiege) {
    const notesPiege = document.getElementById('notesPiege').value;
    if (notesPiege) notes = notesPiege + (notes ? '\n' + notes : '');
  }

  const { error: errCapture } = await supabase
    .from('captures')
    .insert({
      date_capture: document.getElementById('date_capture').value,
      heure_capture: document.getElementById('heure_capture').value,
      methode: document.getElementById('methode').value,
      duree: secondes,
      nombre: totalAsiatique(),
      vv_fondatrices: document.getElementById('asianDetailed').hidden ? 0 : compteursCapture.vv_fondatrices,
      vv_ouvrieres: document.getElementById('asianDetailed').hidden ? 0 : compteursCapture.vv_ouvrieres,
      nombre_europeen: compteursCapture.nombre_europeen,
      nombre_autres: compteursCapture.nombre_autres,
      user_id: session ? session.user.id : null,
      notes,
      poste_id: posteId,
      appat_id: appatId,
      meteo_temp: estRaquette && document.getElementById('meteo_temp').value !== '' ? parseFloat(document.getElementById('meteo_temp').value) : null,
      meteo_conditions: estRaquette ? (document.getElementById('meteo_conditions').value || null) : null
    });

  if (errCapture) {
    alert(errCapture.message);
    console.error(errCapture);
    submitBtn.disabled = false;
    submitBtn.textContent = 'Enregistrer';
    return;
  }

  alert('Capture enregistrée !');

  document.getElementById('methode').value = '';
  Object.keys(compteursCapture).forEach((cle) => { compteursCapture[cle] = 0; });
  detailsAsiatiquesOuvertsManuellement = false;
  document.getElementById('notes').value = '';
  document.getElementById('notesPiege').value = '';
  document.getElementById('selectPoste').value = '';
  mettreAJourMethodePoste();
  mettreAJourAffichagePiege();
  mettreAJourAffichageDuree();
  clearInterval(chronoInterval);
  chronoInterval = null;
  chronoEnCours = false;
  secondes = 0;
  afficherChrono();
  startButton.disabled = false;
  stopButton.disabled = true;
  initialiserValeursParDefaut();
  actualiserPeriodeCapture();
  actualiserCompteursCapture();
  recupererMeteo();

  submitBtn.disabled = false;
  submitBtn.textContent = 'Enregistrer';
});

const WMO = {
  0: ['☀️', 'ensoleillé'], 1: ['🌤', 'ensoleillé'], 2: ['⛅', 'nuageux'], 3: ['☁️', 'couvert'],
  45: ['🌫', 'couvert'], 48: ['🌫', 'couvert'], 51: ['🌦', 'bruine'], 53: ['🌦', 'bruine'], 55: ['🌦', 'bruine'],
  61: ['🌧', 'pluie'], 63: ['🌧', 'pluie'], 65: ['🌧', 'pluie'], 71: ['❄️', 'couvert'], 73: ['❄️', 'couvert'], 75: ['❄️', 'couvert'],
  80: ['🌧', 'pluie'], 81: ['🌧', 'pluie'], 82: ['🌧', 'pluie'], 95: ['⛈', 'orage'], 96: ['⛈', 'orage'], 99: ['⛈', 'orage']
};

async function recupererMeteo() {
  const icone = document.getElementById('meteoIcone');
  const texte = document.getElementById('meteoTexte');
  const status = document.getElementById('meteoStatus');
  const edit = document.getElementById('meteoEdit');

  icone.textContent = '⏳';
  texte.textContent = 'Géolocalisation en cours…';
  status.textContent = '';
  edit.style.display = 'none';

  if (!navigator.geolocation) {
    icone.textContent = '📍';
    texte.textContent = 'Géolocalisation non disponible';
    status.textContent = 'Saisissez manuellement ci-dessous.';
    edit.style.display = 'flex';
    return;
  }

  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: lat, longitude: lon } = pos.coords;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weathercode&timezone=auto`;
      const res = await fetch(url);
      const json = await res.json();
      const temp = json.current.temperature_2m;
      const code = json.current.weathercode;
      const [emoji, cond] = WMO[code] || ['🌡️', 'inconnu'];

      icone.textContent = emoji;
      texte.innerHTML = `<strong>${temp} °C</strong> · ${cond.charAt(0).toUpperCase() + cond.slice(1)}`;
      status.textContent = 'Modifiable ci-dessous si nécessaire';

      document.getElementById('meteo_temp').value = temp;
      document.getElementById('meteo_conditions').value = cond;
      edit.style.display = 'flex';

      document.getElementById('meteo_temp').addEventListener('input', syncMeteoAffichage, { once: false });
      document.getElementById('meteo_conditions').addEventListener('change', syncMeteoAffichage, { once: false });
    } catch (err) {
      icone.textContent = '⚠️';
      texte.textContent = 'Erreur météo — saisissez manuellement';
      edit.style.display = 'flex';
    }
  }, () => {
    icone.textContent = '📍';
    texte.textContent = 'Position refusée — saisissez manuellement';
    edit.style.display = 'flex';
  });
}

function syncMeteoAffichage() {
  const temp = document.getElementById('meteo_temp').value;
  const cond = document.getElementById('meteo_conditions').value;
  const [emoji] = WMO[Object.keys(WMO).find((k) => WMO[k][1] === cond)] || ['🌡️'];
  document.getElementById('meteoIcone').textContent = emoji || '🌡️';
  document.getElementById('meteoTexte').innerHTML = `<strong>${temp ? temp + ' °C' : '—'}</strong> · ${cond.charAt(0).toUpperCase() + cond.slice(1)}`;
}

recupererMeteo();
