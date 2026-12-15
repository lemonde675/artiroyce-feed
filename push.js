/* ArtiRoyce — push.js (chargé par accueil.html)
   1) Propose d'activer les notifications (petit encadré ArtiRoyce, jamais imposé).
   2) Enregistre le téléphone auprès de Firebase Cloud Messaging et range son
      « adresse de notification » dans jetonsPush/{uid} (lisible par la personne seule).
   3) Quand on touche une notification : ouvre le bon endroit
      (discussion, appel entrant, liste 🔔).
   Si le téléphone ou le navigateur ne gère pas les notifications, rien ne change. */
(function () {
  'use strict';
  if (window.ArPush) return;

  // Clé publique Web Push (Firebase > Paramètres du projet > Cloud Messaging). Non secrète.
  const VAPID = 'BHBf8oGKf9YQkhJ8eiPtexh14zHO-VcXu6pdyeUtlBpl2Bwtjdi1PYoQckwvBeluHTuhJX1eDgnU7AwehziRF1c';
  const RAPPEL_MS = 3 * 24 * 3600 * 1000; // « Plus tard » : on redemande 3 jours après

  const T = (t) => (window.trApp ? window.trApp(t) : t);
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }

  function supporte() {
    try {
      return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window &&
        window.firebase && typeof firebase.messaging === 'function' &&
        (!firebase.messaging.isSupported || firebase.messaging.isSupported());
    } catch (e) { return false; }
  }

  /* ───────── Enregistrement du téléphone ───────── */
  let enCours = false;
  async function enregistrer(user) {
    if (enCours || !user || !supporte() || Notification.permission !== 'granted') return;
    enCours = true;
    try {
      await navigator.serviceWorker.register('/sw.js').catch(function () {});
      const reg = await navigator.serviceWorker.ready;
      const jeton = await firebase.messaging().getToken({ vapidKey: VAPID, serviceWorkerRegistration: reg });
      if (!jeton) return;
      const cle = 'arPushJeton_' + user.uid;
      let prec = null; try { prec = JSON.parse(ls(cle) || 'null'); } catch (e) {}
      if (prec && prec.j === jeton && Date.now() - prec.t < 3 * 24 * 3600 * 1000) return;
      await firebase.firestore().collection('jetonsPush').doc(user.uid).set({
        tokens: firebase.firestore.FieldValue.arrayUnion(jeton),
        maj: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      ls(cle, JSON.stringify({ j: jeton, t: Date.now() }));
    } catch (e) {
      console.warn('Notifications : enregistrement impossible', e && e.message);
    } finally { enCours = false; }
  }

  /* ───────── Encadré « Activer les notifications » ───────── */
  const CSS = ''
    + '#arPushBox{position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:9000;max-width:460px;margin:0 auto;background:#fff;border-radius:20px;box-shadow:0 10px 34px rgba(0,0,0,.22);padding:16px 16px 14px;font-family:inherit;transform:translateY(130%);transition:transform .3s ease}'
    + '#arPushBox.on{transform:none}'
    + '#arPushBox .ap-l{display:flex;gap:12px;align-items:flex-start}'
    + '#arPushBox .ap-ic{width:44px;height:44px;border-radius:14px;background:linear-gradient(135deg,#e63224,#ff7a45);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0}'
    + '#arPushBox .ap-t{font-size:15.5px;font-weight:800;color:#1a1a2e;margin:2px 0 3px}'
    + '#arPushBox .ap-d{font-size:13.5px;color:#5f6368;line-height:1.4}'
    + '#arPushBox .ap-b{display:flex;gap:10px;margin-top:14px}'
    + '#arPushBox button{flex:1;border:none;border-radius:999px;padding:11px 10px;font-size:14.5px;font-weight:800;cursor:pointer;font-family:inherit}'
    + '#arPushBox .ap-non{background:#f0f2f5;color:#444}'
    + '#arPushBox .ap-oui{background:#e63224;color:#fff}';

  function fermerBox() {
    const b = document.getElementById('arPushBox');
    if (!b) return;
    b.classList.remove('on');
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 350);
  }
  function montrerBox(user, surActiver) {
    if (document.getElementById('arPushBox')) return;
    if (!document.getElementById('arPushCss')) {
      const st = document.createElement('style'); st.id = 'arPushCss'; st.textContent = CSS; document.head.appendChild(st);
    }
    const b = document.createElement('div');
    b.id = 'arPushBox'; b.setAttribute('translate', 'no');
    b.innerHTML = '<div class="ap-l"><div class="ap-ic">🔔</div><div>'
      + '<div class="ap-t">' + T('Activez les notifications') + '</div>'
      + '<div class="ap-d">' + T('Recevez vos messages, appels et réactions même quand ArtiRoyce est fermé.') + '</div>'
      + '</div></div><div class="ap-b"><button class="ap-non">' + T('Plus tard') + '</button>'
      + '<button class="ap-oui">' + T('Activer') + '</button></div>';
    document.body.appendChild(b);
    requestAnimationFrame(function () { requestAnimationFrame(function () { b.classList.add('on'); }); });
    b.querySelector('.ap-non').onclick = function () { ls('arPushPlusTard', String(Date.now())); fermerBox(); };
    b.querySelector('.ap-oui').onclick = function () {
      fermerBox();
      if (typeof surActiver === 'function') { surActiver(); return; }
      try {
        Promise.resolve(Notification.requestPermission()).then(function (r) {
          if (r === 'granted') enregistrer(user);
          else ls('arPushPlusTard', String(Date.now()));
        });
      } catch (e) {}
    };
  }

  function proposer(user) {
    if (!supporte() || !user) return;
    if (Notification.permission === 'granted') { enregistrer(user); return; }
    if (Notification.permission !== 'default') return; // refusé : on n'insiste pas
    const plusTard = Number(ls('arPushPlusTard') || 0);
    if (plusTard && Date.now() - plusTard < RAPPEL_MS) return;
    // Après quelques secondes, pour ne pas gêner l'arrivée sur l'Accueil.
    setTimeout(function () {
      const u = firebase.auth().currentUser;
      if (u && u.uid === user.uid && Notification.permission === 'default') montrerBox(u);
    }, 12000);
  }

  /* ───────── Ouverture depuis une notification ───────── */
  function attendre(test, fn, max) {
    let n = 0;
    (function boucle() {
      let ok = false; try { ok = test(); } catch (e) {}
      if (ok) { try { fn(); } catch (e) {} return; }
      if (++n < (max || 60)) setTimeout(boucle, 250);
    })();
  }
  function chargerDiscussion() {
    const ifr = document.getElementById('discFrame');
    if (ifr && !ifr.getAttribute('src') && ifr.dataset.src) {
      ifr.src = ifr.dataset.src;
      ifr.addEventListener('load', function () {
        try { ifr.contentWindow.postMessage({ type: 'parentFrame' }, '*'); } catch (err) {}
      });
    }
  }
  function traiter(params) {
    const chat = params.get('chat'), appel = params.get('appel');
    if (appel) {
      // L'écran d'appel entrant vient de Répert-Discussion : on le charge tout de suite.
      attendre(function () { return firebase.auth().currentUser; }, chargerDiscussion, 80);
    } else if (chat) {
      attendre(function () { return firebase.auth().currentUser && typeof window.ouvrirChatDepuisOffre === 'function'; },
        function () { window.ouvrirChatDepuisOffre({ uid: chat }); }, 80);
    } else if (params.get('discussion')) {
      attendre(function () { return firebase.auth().currentUser && typeof window.goToPanel === 'function'; },
        function () { window.goToPanel(6); }, 80);
    } else if (params.get('notifs')) {
      attendre(function () { return firebase.auth().currentUser && window.ArNotif && window.ArNotif.ouvrirListe; },
        function () { window.ArNotif.ouvrirListe(); }, 80);
    }
  }
  // Au chargement : lit les paramètres puis les retire de l'adresse.
  (function () {
    try {
      const p = new URLSearchParams(location.search);
      if (!(p.get('chat') || p.get('appel') || p.get('discussion') || p.get('notifs'))) return;
      traiter(p);
      ['chat', 'appel', 'discussion', 'notifs'].forEach(function (k) { p.delete(k); });
      const reste = p.toString();
      history.replaceState(history.state, '', location.pathname + (reste ? '?' + reste : '') + location.hash);
    } catch (e) {}
  })();
  // Application déjà ouverte : sw.js nous transmet le lien de la notification touchée.
  try {
    navigator.serviceWorker && navigator.serviceWorker.addEventListener('message', function (ev) {
      const d = ev.data || {};
      if (d.type !== 'arPushClic' || !d.lien) return;
      try { traiter(new URL(d.lien, location.origin).searchParams); } catch (e) {}
    });
  } catch (e) {}

  /* ───────── Application native (Android, Capacitor) ─────────
     Dans l'application installée depuis le Play Store, les notifications passent
     par Android lui-même (plus fiables, et avec la sonnerie d'appel). */
  function natif() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
  }
  function pluginPush() {
    try {
      const C = window.Capacitor;
      if (C.Plugins && C.Plugins.PushNotifications) return C.Plugins.PushNotifications;
      if (typeof C.registerPlugin === 'function') return C.registerPlugin('PushNotifications');
    } catch (e) {}
    return null;
  }
  let natifPret = false;
  async function natifDemarrer(user) {
    const P = pluginPush();
    if (!P || !user) return;
    if (!natifPret) {
      natifPret = true;
      try {
        await P.createChannel({ id: 'appels', name: T('Appels'), description: T('Appels entrants'), importance: 5, visibility: 1, vibration: true });
        await P.createChannel({ id: 'messages', name: T('Messages'), description: T('Messages et activité'), importance: 4, visibility: 1, vibration: true });
      } catch (e) {}
      P.addListener('registration', async function (t) {
        const u = firebase.auth().currentUser;
        if (!u || !t || !t.value) return;
        const cle = 'arPushNatif_' + u.uid;
        let prec = null; try { prec = JSON.parse(ls(cle) || 'null'); } catch (e) {}
        if (prec && prec.j === t.value && Date.now() - prec.t < 3 * 24 * 3600 * 1000) return;
        try {
          await firebase.firestore().collection('jetonsPush').doc(u.uid).set({
            tokensNatifs: firebase.firestore.FieldValue.arrayUnion(t.value),
            maj: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          ls(cle, JSON.stringify({ j: t.value, t: Date.now() }));
        } catch (e) { console.warn('Notifications (natif) :', e && e.message); }
      });
      P.addListener('pushNotificationActionPerformed', function (a) {
        const d = (a && a.notification && a.notification.data) || {};
        if (d.lien) { try { traiter(new URL(d.lien, location.origin).searchParams); } catch (e) {} }
      });
    }
    try {
      let perm = await P.checkPermissions();
      if (perm.receive === 'granted') { await P.register(); return; }
      if (perm.receive === 'denied') return;
      const plusTard = Number(ls('arPushPlusTard') || 0);
      if (plusTard && Date.now() - plusTard < RAPPEL_MS) return;
      setTimeout(function () {
        const u = firebase.auth().currentUser;
        if (u && u.uid === user.uid) montrerBox(u, async function () {
          try {
            const r = await P.requestPermissions();
            if (r.receive === 'granted') await P.register();
            else ls('arPushPlusTard', String(Date.now()));
          } catch (e) {}
        });
      }, 12000);
    } catch (e) {}
  }

  /* ───────── Démarrage ───────── */
  function demarrer() {
    if (!window.firebase || !firebase.auth) return;
    firebase.auth().onAuthStateChanged(function (u) { if (!u) return; if (natif()) natifDemarrer(u); else proposer(u); });
  }
  demarrer();

  window.ArPush = {
    activer: function () {
      const u = window.firebase && firebase.auth().currentUser;
      if (!u || !supporte()) return Promise.resolve(false);
      return Promise.resolve(Notification.requestPermission()).then(function (r) { if (r === 'granted') enregistrer(u); return r === 'granted'; });
    },
    etat: function () { return natif() ? 'natif' : (supporte() ? Notification.permission : 'non-supporte'); }
  };
})();
