/* ArtiRoyce — push-envoi.js
   Demande au serveur (/api/notifier) de prévenir le téléphone du destinataire,
   même quand ArtiRoyce y est fermé. Le serveur relit lui-même le document
   (notification, message ou appel) avant d'envoyer quoi que ce soit.

   ArPushEnvoi.notif(dest, idNotification [, jetonFn])
   ArPushEnvoi.message(idConversation, idMessage)
   ArPushEnvoi.appel(idAppel)
   ArPushEnvoi.surveiller()   (Discussion) : repère tout seul les nouveaux messages
                              et appels créés sur la page, sans modifier appels.js.
   Tout est silencieux : si l'envoi échoue, rien ne change pour l'utilisateur. */
(function () {
  'use strict';
  if (window.ArPushEnvoi) return;

  async function jetonCompat() {
    try {
      const u = window.firebase && firebase.auth && firebase.auth().currentUser;
      return u ? await u.getIdToken() : null;
    } catch (e) { return null; }
  }

  async function poster(corps, jetonFn) {
    try {
      const jeton = await (jetonFn || jetonCompat)();
      if (!jeton) return;
      await fetch('/api/notifier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + jeton },
        body: JSON.stringify(corps),
        keepalive: true
      });
    } catch (e) { /* silencieux */ }
  }

  function notif(dest, id, jetonFn) { if (dest && id) poster({ genre: 'notif', dest: dest, id: id }, jetonFn); }
  function message(conv, id) { if (conv && id) poster({ genre: 'message', conv: conv, id: id }); }
  function appel(id) { if (id) poster({ genre: 'appel', id: id }); }

  // Repère les créations de messages / d'appels faites avec Firestore (version « compat »).
  let surveille = false;
  function surveiller() {
    if (surveille) return;
    try {
      const CR = window.firebase && firebase.firestore && firebase.firestore.CollectionReference;
      if (!CR || !CR.prototype || !CR.prototype.add) return;
      surveille = true;
      const origine = CR.prototype.add;
      CR.prototype.add = function () {
        const p = origine.apply(this, arguments);
        try {
          const chemin = String(this.path || '');
          let m;
          if ((m = /^conversations\/([^/]+)\/messages$/.exec(chemin))) {
            const conv = m[1];
            p.then(function (ref) { if (ref && ref.id) message(conv, ref.id); }).catch(function () {});
          } else if (chemin === 'appels') {
            p.then(function (ref) { if (ref && ref.id) appel(ref.id); }).catch(function () {});
          }
        } catch (e) {}
        return p;
      };
    } catch (e) {}
  }

  window.ArPushEnvoi = { notif: notif, message: message, appel: appel, surveiller: surveiller };
})();
