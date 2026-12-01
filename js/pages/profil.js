import { supabase } from '../supabase.js';
import { initUserBar } from '../auth.js';

const form = document.getElementById('profileForm');
const emailInput = document.getElementById('profileEmail');
const nameInput = document.getElementById('profileName');
const saveButton = document.getElementById('saveProfile');
const message = document.getElementById('profileMessage');

function afficherMessage(texte, type) {
  message.textContent = texte;
  message.className = `message ${type}`;
}

const { session, profil } = await initUserBar({ elementId: 'userBar' });

if (!session) {
  window.location.href = 'login.html';
} else if (!profil) {
  afficherMessage('Impossible de charger votre profil.', 'error');
  form.hidden = true;
} else {
  emailInput.value = session.user.email || '';
  nameInput.value = profil.pseudo || '';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const pseudo = nameInput.value.trim();

    if (!pseudo) {
      afficherMessage('Veuillez renseigner votre pseudo.', 'error');
      nameInput.focus();
      return;
    }

    saveButton.disabled = true;
    afficherMessage('Enregistrement…', '');

    const { error } = await supabase
      .from('profils')
      .update({ pseudo })
      .eq('id', session.user.id);

    saveButton.disabled = false;
    if (error) {
      afficherMessage('Impossible d\u2019enregistrer les modifications.', 'error');
      console.error('Erreur mise à jour du profil:', error);
      return;
    }

    afficherMessage('Profil mis à jour.', 'success');
  });
}
