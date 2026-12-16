import { supabase } from '../supabase.js';
import { initUserBar } from '../auth.js';
import { escapeHtml } from '../utils/escape.js';

supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    window.location.href = 'reset-password.html';
  }
});

const { session, profil } = await initUserBar({ elementId: 'userBar', montrerConnexion: false });
const estAdmin = profil?.role === 'admin';

if (!session) {
  document.querySelectorAll('.hub-protege').forEach((entry) => {
    entry.style.display = 'none';
  });
} else {
  const homeHeroConnectedActions = document.getElementById('homeHeroConnectedActions');
  if (homeHeroConnectedActions) homeHeroConnectedActions.style.display = '';

  const homeHeroNote = document.getElementById('homeHeroNote');
  if (homeHeroNote) homeHeroNote.style.display = 'none';

  const lienMesStats = document.getElementById('lienMesStats');
  if (lienMesStats) lienMesStats.style.display = '';

  // Connecté : masquer la section d'explication "Comment ça marche"
  const sectionCcm = document.getElementById('commentCaMarche');
  if (sectionCcm) sectionCcm.style.display = 'none';

  ['lienConnexion', 'lienInscription'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });

  const authWrap = document.querySelector('.auth-buttons');
  if (authWrap) authWrap.style.display = 'none';
}

function afficherDateRappel(date) {
  if (!date) return 'Date non précisée';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric'
  }).format(new Date(`${date}T00:00:00`));
}

async function chargerCommentairesAValider() {
  if (!estAdmin) return;

  const section = document.getElementById('adminCommentModeration');
  const list = document.getElementById('adminCommentsList');
  const count = document.getElementById('adminCommentsCount');
  const message = document.getElementById('adminCommentsMessage');
  if (!section || !list || !count || !message) return;

  section.style.display = '';
  const { data: commentaires, error } = await supabase
    .from('commentaires')
    .select('id, contenu, created_at, auteur_id, profils(pseudo), articles(titre, slug)')
    .eq('statut', 'en_attente')
    .order('created_at', { ascending: true });

  if (error) {
    count.textContent = 'Erreur';
    list.textContent = 'Impossible de charger les commentaires à valider.';
    console.error('Erreur chargement commentaires à modérer:', error);
    return;
  }

  const enAttente = commentaires || [];
  count.textContent = `${enAttente.length} à valider`;
  if (!enAttente.length) {
    list.textContent = 'Aucun commentaire en attente.';
    return;
  }

  list.innerHTML = enAttente.map((commentaire) => {
    const date = new Date(commentaire.created_at).toLocaleDateString('fr-FR', {
      day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
    const pseudo = commentaire.auteur_id
      ? (commentaire.profils?.pseudo || 'Utilisateur')
      : 'Anonyme';
    const article = commentaire.articles;
    const lienArticle = article?.slug
      ? `<a class="admin-comment-article" href="/blog/article.html?slug=${encodeURIComponent(article.slug)}">${escapeHtml(article.titre || 'Article sans titre')}</a>`
      : '<span class="admin-comment-article">Article indisponible</span>';

    return `
      <article class="admin-comment-row">
        <div class="admin-comment-info">
          <div class="admin-comment-meta"><strong>${escapeHtml(pseudo)}</strong><time>${date}</time></div>
          ${lienArticle}
          <p class="admin-comment-content">${escapeHtml(commentaire.contenu)}</p>
        </div>
        <button type="button" class="admin-comment-approve" data-id="${commentaire.id}">Valider</button>
      </article>
    `;
  }).join('');

  list.querySelectorAll('.admin-comment-approve').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      message.textContent = '';
      const { error: erreurValidation } = await supabase
        .from('commentaires')
        .update({ statut: 'publie' })
        .eq('id', button.dataset.id);

      if (erreurValidation) {
        message.textContent = `La validation a échoué : ${erreurValidation.message}`;
        button.disabled = false;
        return;
      }

      await chargerCommentairesAValider();
    });
  });
}

async function chargerRappels() {
  if (!session) return;

  const section = document.getElementById('homeReminders');
  const list = document.getElementById('homeRemindersList');
  const count = document.getElementById('homeRemindersCount');
  if (!section || !list) return;

  const { data: rappels, error } = await supabase
    .from('traitements_ruchers')
    .select('id, intitule, date_traitement, date_changement_lanieres, date_retrait_lanieres, changement_lanieres_fait, retrait_lanieres_fait, ruchers(nom)')
    .eq('user_id', session.user.id)
    .order('date_traitement', { ascending: false });

  if (error || !rappels?.length) return;

  const elements = rappels.flatMap((rappel) => [
    { ...rappel, etape: 'Changer les lanières', etapeCle: 'changement', date: rappel.date_changement_lanieres, fait: rappel.changement_lanieres_fait },
    { ...rappel, etape: 'Enlever les lanières', etapeCle: 'retrait', date: rappel.date_retrait_lanieres, fait: rappel.retrait_lanieres_fait }
  ]).filter((rappel) => rappel.date && !rappel.fait);

  if (!elements.length) return;

  list.innerHTML = elements.map((rappel) => `
    <label class="home-reminder-row">
      <input type="checkbox" class="home-reminder-check" data-id="${rappel.id}" data-etape="${rappel.etapeCle}"
        aria-label="Valider : ${escapeHtml(rappel.etape)}">
      <span class="home-reminder-content">
        <strong>${escapeHtml(rappel.etape)} — ${escapeHtml(rappel.intitule)}</strong>
        <small>${escapeHtml(rappel.ruchers?.nom || 'Rucher')} · ${afficherDateRappel(rappel.date)}</small>
      </span>
    </label>
  `).join('');
  count.textContent = `${elements.length} rappel${elements.length > 1 ? 's' : ''}`;
  section.style.display = '';

  list.querySelectorAll('.home-reminder-check').forEach((checkbox) => {
    checkbox.addEventListener('change', () => validerRappel(checkbox));
  });
}

async function validerRappel(checkbox) {
  const colonne = checkbox.dataset.etape === 'changement'
    ? 'changement_lanieres_fait'
    : 'retrait_lanieres_fait';
  checkbox.disabled = true;

  const { error } = await supabase.from('traitements_ruchers')
    .update({ [colonne]: true })
    .eq('id', checkbox.dataset.id)
    .eq('user_id', session.user.id);

  if (error) {
    checkbox.checked = false;
    checkbox.disabled = false;
    return;
  }

  const row = checkbox.closest('.home-reminder-row');
  row?.classList.add('is-done');
  setTimeout(() => {
    row?.remove();
    const remaining = document.querySelectorAll('.home-reminder-row').length;
    const count = document.getElementById('homeRemindersCount');
    if (count) count.textContent = `${remaining} rappel${remaining > 1 ? 's' : ''}`;
    if (!remaining) document.getElementById('homeReminders')?.remove();
  }, 250);
}

chargerRappels();
chargerCommentairesAValider();

function extraireExtrait(contenu, max = 180) {
  if (!contenu) return '';
  return (contenu
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  ).slice(0, max);
}

const featured = document.getElementById('featuredArticle');
if (featured) {
  const { data: dernier } = await supabase
    .from('articles')
    .select('slug, titre, created_at, contenu')
    .eq('publie', true)
    .order('created_at', { ascending: false })
    .limit(1);

  if (dernier && dernier.length > 0) {
    const a = dernier[0];
    const date = new Date(a.created_at).toLocaleDateString('fr-FR', {
      year: 'numeric', month: 'long', day: 'numeric'
    });

    document.getElementById('featuredLien').href = `/blog/article.html?slug=${encodeURIComponent(a.slug)}`;
    document.getElementById('featuredTitre').textContent = a.titre || 'Sans titre';
    document.getElementById('featuredDate').textContent = date;

    const extrait = extraireExtrait(a.contenu);
    document.getElementById('featuredExtrait').textContent = extrait ? `${extrait}…` : '';
    featured.style.display = 'block';
  }
}

const [{ data: captures }, { data: appats }] = await Promise.all([
  supabase.from('captures').select('date_capture, methode, nombre, appat_id'),
  supabase.from('appats').select('id, nom')
]);

const nomsAppats = {};
(appats || []).forEach((a) => {
  if (a.id) nomsAppats[a.id] = a.nom || 'Appât';
});

if (captures) {
  const debutAutomne = '2026-09-01';
  const finAutomne = '2026-12-01';
  let totalAutomne = 0;
  let totalCapturesAvecAppat = 0;
  let nomsAppatsNonAccessibles = false;
  const capturesParMois = Array(3).fill(0);
  const parMethodeSaison = {};
  const parAppatSaison = {};

  captures.forEach((c) => {
    const n = c.nombre || 0;
    const d = c.date_capture || '';

    if (d >= debutAutomne && d < finAutomne) {
      totalAutomne += n;
      const mois = Number(d.slice(5, 7));
      capturesParMois[mois - 9] += n;

      const methode = c.methode || 'Inconnue';
      parMethodeSaison[methode] = (parMethodeSaison[methode] || 0) + n;

      if (c.methode === 'Piège' && c.appat_id) {
        totalCapturesAvecAppat += n;
        const nomAppat = nomsAppats[c.appat_id];
        if (nomAppat) {
          parAppatSaison[nomAppat] = (parAppatSaison[nomAppat] || 0) + n;
        } else {
          nomsAppatsNonAccessibles = true;
        }
      }
    }
  });

  document.getElementById('statAutomne').textContent = totalAutomne;
  document.getElementById('statAutomneLibelle').textContent = 'Automne 2026';

  const maximumMois = Math.max(...capturesParMois, 1);
  const nomsMois = ['Septembre', 'Octobre', 'Novembre'];
  document.querySelectorAll('[data-chart-month]').forEach((bar) => {
    const indexMois = Number(bar.dataset.chartMonth);
    const nombreCaptures = capturesParMois[indexMois];
    const hauteur = Math.max(6, Math.round((nombreCaptures / maximumMois) * 100));
    bar.style.setProperty('--bar-height', `${hauteur}%`);
    bar.parentElement.classList.toggle('is-peak', nombreCaptures > 0 && nombreCaptures === maximumMois);
    bar.parentElement.setAttribute('aria-label', `${nomsMois[indexMois]} 2026 : ${nombreCaptures} capture${nombreCaptures === 1 ? '' : 's'}`);
    document.querySelector(`[data-chart-value="${indexMois}"]`).textContent = nombreCaptures;
  });

  let meilleureMethode = null;
  let meilleurTotal = 0;

  for (const [m, t] of Object.entries(parMethodeSaison)) {
    if (t > meilleurTotal) {
      meilleureMethode = m;
      meilleurTotal = t;
    }
  }

  if (meilleureMethode) {
    document.getElementById('statMethode').textContent = meilleureMethode;
    document.getElementById('statMethodeDetail').textContent = `${meilleurTotal} capture${meilleurTotal === 1 ? '' : 's'} · Automne 2026`;
  } else {
    document.getElementById('statMethodeDetail').textContent = 'Aucune capture cet automne.';
  }

  let meilleurAppat = null;
  let meilleurAppatTotal = 0;

  for (const [a, t] of Object.entries(parAppatSaison)) {
    if (t > meilleurAppatTotal) {
      meilleurAppat = a;
      meilleurAppatTotal = t;
    }
  }

  if (nomsAppatsNonAccessibles) {
    document.getElementById('statAppat').textContent = '';
    document.getElementById('statAppatDetail').textContent = `${totalCapturesAvecAppat} captures avec appât · Automne 2026`;
  } else if (meilleurAppat) {
    document.getElementById('statAppat').textContent = meilleurAppat;
    document.getElementById('statAppatDetail').textContent = `${meilleurAppatTotal} capture${meilleurAppatTotal === 1 ? '' : 's'} · Automne 2026`;
  } else {
    document.getElementById('statAppatDetail').textContent = 'Aucun appât enregistré cet automne.';
  }
}

function initCarrouselActualites() {
  const container = document.getElementById('siteNewsCarousel');
  const prevBtn = document.getElementById('siteNewsPrev');
  const nextBtn = document.getElementById('siteNewsNext');
  const counter = document.getElementById('siteNewsCounter');
  if (!container) return;

  const items = [...container.querySelectorAll('.site-news')];
  if (!items.length) return;

  let index = 0;

  function afficher(nouvelIndex) {
    index = (nouvelIndex + items.length) % items.length;
    items.forEach((item, i) => {
      item.hidden = i !== index;
    });
    if (counter) counter.textContent = `${index + 1} / ${items.length}`;
  }

  prevBtn?.addEventListener('click', () => afficher(index - 1));
  nextBtn?.addEventListener('click', () => afficher(index + 1));

  let touchStartX = null;
  container.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0]?.clientX ?? null;
  }, { passive: true });
  container.addEventListener('touchend', (e) => {
    if (touchStartX === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchStartX) - touchStartX;
    touchStartX = null;
    if (Math.abs(dx) > 40) afficher(index + (dx < 0 ? 1 : -1));
  }, { passive: true });

  afficher(0);
}

initCarrouselActualites();
