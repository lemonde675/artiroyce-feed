// Fonction Vercel : /api/notifier
// Envoie une notification sur le téléphone (même quand ArtiRoyce est fermé)
// grâce à Firebase Cloud Messaging.
//
// La clé privée Firebase reste ici, côté serveur : elle n'est jamais envoyée au navigateur.
// Variable d'environnement requise (Vercel → Settings → Environment Variables) :
//   FIREBASE_SERVICE_ACCOUNT_B64   contenu du fichier .json du compte de service, en base64
//                                  (le préfixe « FIREBASE_SERVICE_ACCOUNT_B64= » est toléré)
//
// Le navigateur envoie, avec l'en-tête Authorization: Bearer <jeton Firebase de l'expéditeur> :
//   { genre: 'notif',   dest, id }        notification 🔔 (utilisateurs/{dest}/notifications/{id})
//   { genre: 'message', conv, id }        message de discussion (conversations/{conv}/messages/{id})
//   { genre: 'appel',   id }              appel entrant (appels/{id})
//
// SÉCURITÉ : le serveur ne croit jamais le texte envoyé par le navigateur. Il relit lui-même
// le document dans la base, vérifie que c'est bien l'expéditeur connecté qui l'a créé, et
// qu'il est récent (quelques minutes) : impossible d'envoyer des notifications inventées.

const crypto = require('crypto');

const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyBS_6CJN7Fu50pMu98sjuRxQetUcLu9l9w';
const PROJET = 'artiroyce-f42e4';
const FS = 'https://firestore.googleapis.com/v1/projects/' + PROJET + '/databases/(default)/documents/';
const MAX_AGE_MS = 3 * 60 * 1000; // un document plus vieux que 3 min ne déclenche plus rien
const MAX_JETONS = 10;            // appareils gardés par personne

/* ───────────── Compte de service ───────────── */
let _compte = null;
function compteService() {
  if (_compte) return _compte;
  let brut = String(process.env.FIREBASE_SERVICE_ACCOUNT_B64 || '').trim();
  if (!brut) return null;
  brut = brut.replace(/^FIREBASE_SERVICE_ACCOUNT_B64\s*=\s*/, '').replace(/^["']|["']$/g, '').trim();
  try {
    const json = brut.charAt(0) === '{' ? brut : Buffer.from(brut.replace(/\s+/g, ''), 'base64').toString('utf8');
    const c = JSON.parse(json);
    if (!c.client_email || !c.private_key) return null;
    c.private_key = String(c.private_key).replace(/\\n/g, '\n');
    _compte = c;
    return c;
  } catch (e) { return null; }
}

let _acces = { jeton: null, expire: 0 };
function b64url(x) { return Buffer.from(x).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
async function jetonAcces() {
  if (_acces.jeton && Date.now() < _acces.expire - 60000) return _acces.jeton;
  const c = compteService();
  if (!c) throw new Error('not_configured');
  const maintenant = Math.floor(Date.now() / 1000);
  const entete = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const corps = b64url(JSON.stringify({
    iss: c.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: maintenant, exp: maintenant + 3600
  }));
  const signe = crypto.createSign('RSA-SHA256');
  signe.update(entete + '.' + corps);
  const jwt = entete + '.' + corps + '.' + b64url(signe.sign(c.private_key));
  const rep = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt
  });
  if (!rep.ok) throw new Error('oauth_' + rep.status);
  const d = await rep.json();
  _acces = { jeton: d.access_token, expire: Date.now() + (d.expires_in || 3600) * 1000 };
  return _acces.jeton;
}

/* ───────────── Firestore (lecture côté serveur) ───────────── */
function valeur(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valeur);
  if ('mapValue' in v) { const o = {}; const f = v.mapValue.fields || {}; for (const k in f) o[k] = valeur(f[k]); return o; }
  return null;
}
function enc(chemin) { return chemin.split('/').map(encodeURIComponent).join('/'); }
async function lireDoc(chemin) {
  const rep = await fetch(FS + enc(chemin), { headers: { Authorization: 'Bearer ' + await jetonAcces() } });
  if (rep.status === 404) return null;
  if (!rep.ok) throw new Error('firestore_' + rep.status);
  const d = await rep.json();
  const o = {}; const f = d.fields || {};
  for (const k in f) o[k] = valeur(f[k]);
  return o;
}
async function ecrireJetons(uid, champ, jetons) {
  const url = FS + enc('jetonsPush/' + uid) + '?updateMask.fieldPaths=' + champ;
  await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + await jetonAcces(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { [champ]: { arrayValue: { values: jetons.map(t => ({ stringValue: t })) } } } })
  }).catch(() => {});
}

/* ───────────── Envoi ───────────── */
async function envoyerA(uid, donnees, appel) {
  const doc = await lireDoc('jetonsPush/' + uid);
  const propre = (l) => (Array.isArray(l) ? l : []).filter(t => typeof t === 'string' && t).slice(-MAX_JETONS);
  const web = propre(doc && doc.tokens);       // navigateur / ancienne appli (Chrome)
  const natifs = propre(doc && doc.tokensNatifs); // application Android native
  if (!web.length && !natifs.length) return 0;
  const acces = await jetonAcces();
  const mortsWeb = [], mortsNatifs = [];
  let ok = 0;

  function message(t, estNatif) {
    if (!estNatif) {
      return { token: t, data: donnees, webpush: { headers: { Urgency: 'high', TTL: appel ? '45' : '86400' } } };
    }
    // Android natif : Android affiche lui-même la notification, même appli fermée.
    return {
      token: t,
      notification: { title: donnees.titre, body: donnees.corps },
      data: donnees,
      android: {
        priority: 'HIGH',
        ttl: appel ? '45s' : '86400s',
        collapse_key: donnees.tag || undefined,
        notification: {
          channel_id: appel ? 'appels' : 'messages',
          tag: donnees.tag || undefined,
          sound: 'default',
          default_vibrate_timings: true,
          notification_priority: appel ? 'PRIORITY_MAX' : 'PRIORITY_HIGH',
          visibility: 'PUBLIC'
        }
      }
    };
  }
  async function un(t, estNatif) {
    const rep = await fetch('https://fcm.googleapis.com/v1/projects/' + PROJET + '/messages:send', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + acces, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: message(t, estNatif) })
    }).catch(() => null);
    if (!rep) return;
    if (rep.ok) { ok++; return; }
    let err = {}; try { err = await rep.json(); } catch (e) {}
    const code = JSON.stringify(err);
    if (rep.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(code) ||
        (rep.status === 400 && /token/i.test(code))) (estNatif ? mortsNatifs : mortsWeb).push(t);
  }
  await Promise.all(web.map(t => un(t, false)).concat(natifs.map(t => un(t, true))));

  const brutsWeb = (doc && Array.isArray(doc.tokens)) ? doc.tokens.length : 0;
  const brutsNatifs = (doc && Array.isArray(doc.tokensNatifs)) ? doc.tokensNatifs.length : 0;
  if (mortsWeb.length || brutsWeb > web.length) await ecrireJetons(uid, 'tokens', web.filter(t => mortsWeb.indexOf(t) < 0));
  if (mortsNatifs.length || brutsNatifs > natifs.length) await ecrireJetons(uid, 'tokensNatifs', natifs.filter(t => mortsNatifs.indexOf(t) < 0));
  return ok;
}

/* ───────────── Textes ───────────── */
const PHRASES = {
  reaction:    n => 'a réagi ' + (n.extrait || '👍') + ' à votre publication',
  commentaire: n => 'a commenté votre publication' + (n.extrait ? ' : « ' + n.extrait + ' »' : ''),
  reponse:     n => 'a répondu à votre commentaire' + (n.extrait ? ' : « ' + n.extrait + ' »' : ''),
  abonne:      () => 's’est abonné(e) à vous',
  candidature: () => 'a postulé à votre offre',
  partage:     () => 'a partagé votre publication',
  reservation: n => 'vous demande un rendez-vous' + (n.extrait ? ' : « ' + n.extrait + ' »' : ''),
  assistance:         n => 'a écrit à l’assistance' + (n.extrait ? ' : « ' + n.extrait + ' »' : ''),
  assistance_reponse: n => 'vous a répondu' + (n.extrait ? ' : « ' + n.extrait + ' »' : '')
};
const PHRASES_STATUT = {
  reaction:    n => 'a réagi ' + (n.extrait || '❤️') + ' à votre statut',
  commentaire: n => 'a répondu à votre statut' + (n.extrait ? ' : « ' + n.extrait + ' »' : '')
};
function couper(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
async function nomDe(uid) {
  try {
    const u = await lireDoc('utilisateurs/' + uid);
    if (!u) return 'Quelqu’un';
    return ((u.prenom || '') + ' ' + (u.nomFamille || u.nom || '')).trim() || u.nom || 'Quelqu’un';
  } catch (e) { return 'Quelqu’un'; }
}
function apercuMessage(m) {
  const t = m.type || 'texte';
  if (m.supprime) return '';
  if (t === 'texte' || !t) return couper(m.texte, 120);
  const L = { image: '📷 Photo', photo: '📷 Photo', video: '🎥 Vidéo', audio: '🎤 Message vocal', vocal: '🎤 Message vocal',
    fichier: '📎 Fichier', file: '📄 Fichier', document: '📎 Fichier', position: '📍 Position', demandePosition: '📍 Demande de position',
    contact: '👤 Contact', sticker: '🧩 Sticker', gif: 'GIF' };
  if (t === 'file' && m.nom) return '📄 ' + couper(m.nom, 80);
  return (L[t] || '💬 Nouveau message') + (m.legende ? ' · ' + couper(m.legende, 80) : '');
}
const recent = (ms) => typeof ms === 'number' && Math.abs(Date.now() - ms) < MAX_AGE_MS;

/* ───────────── Appels réseau d'entrée ───────────── */
async function utilisateurConnecte(req) {
  const h = req.headers['authorization'] || '';
  const jeton = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!jeton) return null;
  try {
    const rep = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: jeton })
    });
    if (!rep.ok) return null;
    const d = await rep.json();
    return (d.users && d.users[0] && d.users[0].localId) || null;
  } catch (e) { return null; }
}
function lireCorps(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') { try { return Promise.resolve(JSON.parse(req.body)); } catch (e) { return Promise.resolve({}); } }
  return new Promise(function (resolve) {
    let s = '';
    req.on('data', function (c) { s += c; if (s.length > 4000) s = ''; });
    req.on('end', function () { try { resolve(JSON.parse(s || '{}')); } catch (e) { resolve({}); } });
  });
}
const idValide = (x) => typeof x === 'string' && /^[A-Za-z0-9_\-]{1,200}$/.test(x);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method_not_allowed' }); }
  if (!compteService()) return res.status(500).json({ error: 'not_configured' });

  const moi = await utilisateurConnecte(req);
  if (!moi) return res.status(401).json({ error: 'unauthenticated' });
  const b = await lireCorps(req);

  try {
    /* 🔔 Notification */
    if (b.genre === 'notif') {
      if (!idValide(b.dest) || !idValide(b.id) || b.dest === moi) return res.status(400).json({ error: 'bad_request' });
      const n = await lireDoc('utilisateurs/' + b.dest + '/notifications/' + b.id);
      if (!n || n.auteurUid !== moi || !recent(n.createdAt)) return res.status(403).json({ error: 'refused' });
      const table = n.page === 'statuts' ? Object.assign({}, PHRASES, PHRASES_STATUT) : PHRASES;
      const phrase = (table[n.type] || (() => 'a interagi avec vous'))(n);
      const nb = await envoyerA(b.dest, {
        type: 'notif', titre: 'ArtiRoyce',
        corps: couper((n.auteurNom || 'Quelqu’un') + ' ' + phrase, 180),
        lien: '/accueil.html?notifs=1', tag: 'notif-' + b.id
      }, false);
      return res.status(200).json({ ok: true, envoyes: nb });
    }

    /* 💬 Message */
    if (b.genre === 'message') {
      if (!idValide(b.conv) || !idValide(b.id)) return res.status(400).json({ error: 'bad_request' });
      const [conv, m] = await Promise.all([
        lireDoc('conversations/' + b.conv),
        lireDoc('conversations/' + b.conv + '/messages/' + b.id)
      ]);
      const participants = (conv && Array.isArray(conv.participants)) ? conv.participants : [];
      if (!m || participants.indexOf(moi) < 0 || m.emetteur !== moi || !recent(m.horodatage)) return res.status(403).json({ error: 'refused' });
      if (m.type === 'system') return res.status(200).json({ ok: true, envoyes: 0 });
      const groupe = conv.type === 'groupe' || participants.length > 2;
      const nom = await nomDe(moi);
      const apercu = apercuMessage(m) || '💬 Nouveau message';
      const donnees = {
        type: 'message',
        titre: couper(groupe ? (conv.nom || 'Groupe') : nom, 60),
        corps: couper(groupe ? nom + ' : ' + apercu : apercu, 180),
        lien: groupe ? '/accueil.html?discussion=1' : '/accueil.html?chat=' + encodeURIComponent(moi),
        tag: 'conv-' + b.conv
      };
      const dests = participants.filter(u => u && u !== moi && idValide(u)).slice(0, 60);
      let nb = 0;
      for (const u of dests) nb += await envoyerA(u, donnees, false);
      return res.status(200).json({ ok: true, envoyes: nb });
    }

    /* 📞 Appel */
    if (b.genre === 'appel') {
      if (!idValide(b.id)) return res.status(400).json({ error: 'bad_request' });
      const a = await lireDoc('appels/' + b.id);
      if (!a || a.appelantUid !== moi || a.statut !== 'sonne' || !recent(a.creeLe) || !idValide(a.destinataireUid))
        return res.status(403).json({ error: 'refused' });
      const video = a.type === 'video';
      const nb = await envoyerA(a.destinataireUid, {
        type: 'appel',
        titre: video ? '📹 Appel vidéo entrant' : '📞 Appel entrant',
        corps: couper(a.appelantNom || await nomDe(moi), 60) + ' vous appelle sur ArtiRoyce',
        lien: '/accueil.html?appel=' + encodeURIComponent(b.id),
        tag: 'appel-' + b.id
      }, true);
      return res.status(200).json({ ok: true, envoyes: nb });
    }

    return res.status(400).json({ error: 'bad_request' });
  } catch (e) {
    console.error('notifier :', e && e.message);
    return res.status(500).json({ error: 'server_error' });
  }
};
