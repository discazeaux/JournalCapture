import { supabase } from '../../js/supabase.js';
import { initUserBar } from '../../js/auth.js';

const mapElement = document.getElementById('cartePiegesPublique');
const statusElement = document.getElementById('cartePubliqueStatut');
const countElement = document.getElementById('compteurPiegesPublics');
const dataGouvCheckbox = document.getElementById('inclureDataGouv');
const dataGouvInfoElement = document.getElementById('infoDataGouv');

await initUserBar({ elementId: 'userBar' });

const map = L.map(mapElement, {
  minZoom: 5,
  maxZoom: 13,
  scrollWheelZoom: false
}).setView([46.6, 2.4], 6);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 13,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

let coucheDensite = null;
let zonesSupabase = [];
let zonesDataGouv = [];
let sourcesDataGouv = [];
let zonesAffichees = [];
let vueInitialisee = false;

function setStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.classList.toggle('is-error', isError);
  statusElement.hidden = !message;
}

function extraireCoordonnees(item) {
  if (!item || typeof item !== 'object') return null;

  if (item.geometry?.type === 'Point' && Array.isArray(item.geometry.coordinates)) {
    const [lng, lat] = item.geometry.coordinates.map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
  }

  const geoPoint = item.geo_point_2d || item.coordonnees || item.coordinates;
  if (typeof geoPoint === 'string') {
    const parts = geoPoint.split(',').map((s) => Number(s.trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      return [parts[0], parts[1]];
    }
  }
  if (geoPoint && typeof geoPoint === 'object') {
    if (Array.isArray(geoPoint) && geoPoint.length >= 2) {
      const [lat, lng] = geoPoint.map(Number);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
    }
    const lat = Number(geoPoint.lat ?? geoPoint.latitude);
    const lng = Number(geoPoint.lon ?? geoPoint.lng ?? geoPoint.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
  }

  const lat = Number(item.latitude ?? item.lat ?? item.y);
  const lng = Number(item.longitude ?? item.lon ?? item.lng ?? item.x);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
    return [lat, lng];
  }

  return null;
}

function agregerPointsEnGrille(points) {
  const mailles = new Map();

  points.forEach(([lat, lng]) => {
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
    const cellLat = Math.floor(lat / 0.009);
    const cellLng = Math.floor(lng / 0.013);
    const cle = `${cellLat}:${cellLng}`;
    const existante = mailles.get(cle) || {
      lat_centre: (cellLat + 0.5) * 0.009,
      lng_centre: (cellLng + 0.5) * 0.013,
      nb_pieges: 0
    };
    existante.nb_pieges += 1;
    mailles.set(cle, existante);
  });

  return [...mailles.values()];
}

function fusionnerZones(listeA, listeB) {
  const fusion = new Map();

  [...listeA, ...listeB].forEach((zone) => {
    const lat = Number(zone.lat_centre);
    const lng = Number(zone.lng_centre);
    const cellLat = Math.round(lat / 0.009 - 0.5);
    const cellLng = Math.round(lng / 0.013 - 0.5);
    const cle = `${cellLat}:${cellLng}`;
    const existante = fusion.get(cle) || { lat_centre: lat, lng_centre: lng, nb_pieges: 0 };
    existante.nb_pieges += Number(zone.nb_pieges) || 0;
    fusion.set(cle, existante);
  });

  return [...fusion.values()];
}

function creerCoucheDensite(zonesActives) {
  const zonesTriees = [...zonesActives]
    .filter((z) => Number(z.nb_pieges) >= 2)
    .sort((a, b) => Number(a.nb_pieges) - Number(b.nb_pieges));

  const CoucheDensite = L.GridLayer.extend({
    createTile(coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (!ctx) return tile;

      // Fond continu gris très léger pour les zones sans piège ou avec au plus 1 piège
      ctx.fillStyle = 'rgba(110, 110, 110, 0.12)';
      ctx.fillRect(0, 0, size.x, size.y);

      const tileOriginX = coords.x * size.x;
      const tileOriginY = coords.y * size.y;

      zonesTriees.forEach((zone) => {
        const lat = Number(zone.lat_centre);
        const lng = Number(zone.lng_centre);
        const nb = Number(zone.nb_pieges);
        const metersPerPixel = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / (2 ** coords.z);
        const radiusPx = Math.max(12, 1100 / metersPerPixel);
        const point = map.project([lat, lng], coords.z);
        const cx = point.x - tileOriginX;
        const cy = point.y - tileOriginY;

        if (cx + radiusPx < 0 || cx - radiusPx > size.x || cy + radiusPx < 0 || cy - radiusPx > size.y) {
          return;
        }

        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const mask = ctx.createRadialGradient(cx, cy, radiusPx * 0.25, cx, cy, radiusPx);
        mask.addColorStop(0, 'rgba(0, 0, 0, 1)');
        mask.addColorStop(0.65, 'rgba(0, 0, 0, 0.75)');
        mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = mask;
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const couleur = nb > 5
          ? ['rgba(51, 139, 88, 0.50)', 'rgba(51, 139, 88, 0.30)', 'rgba(51, 139, 88, 0)']
          : ['rgba(230, 145, 35, 0.48)', 'rgba(230, 145, 35, 0.28)', 'rgba(230, 145, 35, 0)'];

        const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.2, cx, cy, radiusPx);
        grad.addColorStop(0, couleur[0]);
        grad.addColorStop(0.6, couleur[1]);
        grad.addColorStop(1, couleur[2]);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      });

      return tile;
    }
  });

  return new CoucheDensite({ zIndex: 10 });
}

function afficherZones() {
  const inclureDataGouv = Boolean(dataGouvCheckbox?.checked);
  zonesAffichees = inclureDataGouv ? fusionnerZones(zonesSupabase, zonesDataGouv) : zonesSupabase;

  if (coucheDensite) coucheDensite.remove();
  coucheDensite = creerCoucheDensite(zonesAffichees).addTo(map);

  const totalPieges = zonesAffichees.reduce((acc, zone) => acc + (Number(zone.nb_pieges) || 0), 0);
  countElement.textContent = `${totalPieges} piège${totalPieges > 1 ? 's' : ''} actif${totalPieges > 1 ? 's' : ''}`;

  if (!zonesAffichees.length) {
    setStatus('Aucun piège actif géolocalisé pour le moment.');
  } else {
    setStatus('');
  }

  if (dataGouvInfoElement) {
    if (inclureDataGouv && sourcesDataGouv.length) {
      const details = sourcesDataGouv.map((s) => `${s.org} (${s.date})`).join(' · ');
      dataGouvInfoElement.textContent = `Données publiques data.gouv.fr (Licence Ouverte v2.0) : ${details}`;
      dataGouvInfoElement.hidden = false;
    } else {
      dataGouvInfoElement.textContent = '';
      dataGouvInfoElement.hidden = true;
    }
  }

  if (!vueInitialisee && zonesAffichees.length) {
    vueInitialisee = true;
    const bounds = zonesAffichees.map((z) => [Number(z.lat_centre), Number(z.lng_centre)]);
    if (bounds.length === 1) {
      map.setView(bounds[0], 11);
    } else {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 12 });
    }
  }
}

function parserLigneCsv(ligne, separateur) {
  const valeurs = [];
  let courant = '';
  let dansGuillemets = false;

  for (let i = 0; i < ligne.length; i += 1) {
    const c = ligne[i];
    if (c === '"') {
      if (dansGuillemets && ligne[i + 1] === '"') {
        courant += '"';
        i += 1;
      } else {
        dansGuillemets = !dansGuillemets;
      }
    } else if (c === separateur && !dansGuillemets) {
      valeurs.push(courant.trim());
      courant = '';
    } else {
      courant += c;
    }
  }
  valeurs.push(courant.trim());
  return valeurs;
}

function parserCsv(texte) {
  const lignes = texte.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
  if (lignes.length < 2) return [];

  const separateur = lignes[0].split(';').length > lignes[0].split(',').length ? ';' : ',';
  const entetes = parserLigneCsv(lignes[0], separateur).map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());

  return lignes.slice(1).map((ligne) => {
    const cellules = parserLigneCsv(ligne, separateur);
    const objet = {};
    entetes.forEach((cle, index) => {
      objet[cle] = cellules[index] ?? '';
    });
    return objet;
  });
}

function choisirRessource(resources = []) {
  const formatsPrioritaires = ['geojson', 'json', 'csv'];
  for (const format of formatsPrioritaires) {
    const trouvée = resources.find((r) => (r.format || '').toLowerCase() === format && r.url);
    if (trouvée) return { resource: trouvée, format };
  }
  return null;
}

async function chargerDonneesDataGouv() {
  try {
    const response = await fetch('https://www.data.gouv.fr/api/1/datasets/?q=piege+frelon&page_size=10');
    if (!response.ok) return;
    const { data: datasets = [] } = await response.json();

    const pointsCollectes = [];
    const sources = [];

    const chargements = datasets.map(async (dataset) => {
      const choix = choisirRessource(dataset.resources);
      if (!choix) return;

      const { resource, format } = choix;
      const res = await fetch(resource.url);
      if (!res.ok) return;

      let items = [];
      if (format === 'csv') {
        items = parserCsv(await res.text());
      } else {
        const payload = await res.json();
        items = Array.isArray(payload) ? payload : (payload.features || payload.results || payload.records || []);
      }

      const coords = items.map(extraireCoordonnees).filter(Boolean);
      if (!coords.length) return;

      pointsCollectes.push(...coords);
      const dateRaw = dataset.last_modified || dataset.last_update || resource.last_modified;
      const dateFr = dateRaw ? new Date(dateRaw).toLocaleDateString('fr-FR') : 'date inconnue';
      sources.push({ org: dataset.organization?.name || dataset.title, date: `màj ${dateFr}` });
    });

    await Promise.allSettled(chargements);
    zonesDataGouv = agregerPointsEnGrille(pointsCollectes);
    sourcesDataGouv = sources;
    afficherZones();
  } catch (error) {
    console.warn('Données data.gouv.fr indisponibles:', error);
  }
}

map.on('click', (event) => {
  const proche = zonesAffichees
    .map((z) => ({
      zone: z,
      distance: map.distance(event.latlng, [Number(z.lat_centre), Number(z.lng_centre)])
    }))
    .filter((item) => item.distance <= 1100)
    .sort((a, b) => a.distance - b.distance)[0];

  const nb = Number(proche?.zone?.nb_pieges || 0);
  const texte = nb > 5
    ? `<strong>Zone bien couverte</strong><br>${nb} pièges actifs sur ~1 km`
    : nb >= 2
      ? `<strong>Zone moyennement couverte</strong><br>${nb} pièges actifs sur ~1 km`
      : '<strong>Zone peu couverte</strong><br>0 à 1 piège actif sur ~1 km';

  L.popup().setLatLng(event.latlng).setContent(texte).openOn(map);
});

dataGouvCheckbox?.addEventListener('change', afficherZones);

const { data, error } = await supabase.rpc('get_densite_pieges_publique');

if (error) {
  console.error('Erreur chargement carte publique des pièges:', error);
  setStatus('Impossible de charger la carte publique. Exécutez sql/carte_pieges_publique.sql dans Supabase.', true);
} else {
  zonesSupabase = data || [];
  afficherZones();
}

chargerDonneesDataGouv();

window.addEventListener('resize', () => map.invalidateSize());
