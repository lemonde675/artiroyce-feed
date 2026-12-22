/* presence.js — point vert « en ligne », version légère.
   Avant : le signal « je suis là » était écrit toutes les 25 s sur la fiche complète
   de la personne (utilisateurs/{uid}, avec ses photos de profil). Chaque page qui
   surveillait quelqu'un retéléchargeait cette grosse fiche à chaque signal.
   Maintenant : le signal va dans une toute petite fiche à part, presence/{uid},
   qui ne contient que trois dates. La grande fiche n'est mise à jour que toutes
   les 5 minutes (pour « vu à … » dans l'administration).
   Si la règle Firestore « presence » n'est pas encore en place, tout continue
   comme avant (repli automatique sur la fiche utilisateur). */
(function () {
  if (window.ArPresence) return;
  var COL = 'presence';
  var ecritureRefusee = false, lectureRefusee = false;
  var derniereCopieProfil = 0;
  var cacheProfil = {};               // uid -> { t, d } : repli lu au plus toutes les 10 min
  var CINQ_MIN = 5 * 60000, DIX_MIN = 10 * 60000;

  function fs() { try { return (window.firebase && firebase.firestore) ? firebase.firestore() : null; } catch (e) { return null; } }
  function ts() { return firebase.firestore.FieldValue.serverTimestamp(); }
  function ms(v) { if (!v) return 0; try { return v.toDate ? v.toDate().getTime() : new Date(v).getTime(); } catch (e) { return 0; } }
  function refus(e) { return e && (e.code === 'permission-denied' || /permission/i.test(e.message || '')); }

  function signalMs(d) { return d ? Math.max(ms(d.derniereVue), ms(d.derniereActivite)) : 0; }
  function horsLigneMs(d) { return d ? ms(d.horsLigneDepuis) : 0; }
  function fusion(a, b) {
    if (!a) return b || null; if (!b) return a;
    var r = {};
    ['derniereVue', 'derniereActivite', 'horsLigneDepuis'].forEach(function (k) { r[k] = ms(a[k]) >= ms(b[k]) ? a[k] : b[k]; });
    return r;
  }
  function profilEnCache(uid) {
    var c = cacheProfil[uid];
    // Règle « presence » absente : on relit comme avant (≈ chaque minute). Sinon (personne
    // simplement absente depuis longtemps) : au plus toutes les 10 minutes.
    var duree = lectureRefusee ? 50000 : DIX_MIN;
    if (c && (Date.now() - c.t) < duree) return Promise.resolve(c.d);
    var db = fs(); if (!db) return Promise.resolve(null);
    return db.collection('utilisateurs').doc(uid).get().then(function (s) {
      var d = s.exists ? s.data() : null;
      var p = d ? { derniereVue: d.derniereVue, derniereActivite: d.derniereActivite, horsLigneDepuis: d.horsLigneDepuis } : null;
      cacheProfil[uid] = { t: Date.now(), d: p };
      return p;
    }).catch(function () { return null; });
  }

  function battre(uid) {
    var db = fs(); if (!db || !uid) return;
    var maintenant = Date.now();
    if (!ecritureRefusee) {
      db.collection(COL).doc(uid).set({ derniereVue: ts(), derniereActivite: ts() }, { merge: true }).catch(function (e) {
        if (!refus(e)) return;
        ecritureRefusee = true;
        db.collection('utilisateurs').doc(uid).set({ derniereVue: ts(), derniereActivite: ts() }, { merge: true }).catch(function () {});
      });
    }
    if (ecritureRefusee || (maintenant - derniereCopieProfil) > CINQ_MIN) {
      derniereCopieProfil = maintenant;
      db.collection('utilisateurs').doc(uid).set({ derniereVue: ts(), derniereActivite: ts() }, { merge: true }).catch(function () {});
    }
  }
  function sortie(uid) {
    var db = fs(); if (!db || !uid) return;
    if (!ecritureRefusee) db.collection(COL).doc(uid).set({ horsLigneDepuis: ts() }, { merge: true }).catch(function () {});
    db.collection('utilisateurs').doc(uid).set({ horsLigneDepuis: ts() }, { merge: true }).catch(function () {});
  }

  // Lecture unique (pour les points verts des listes).
  function lire(uid) {
    var db = fs(); if (!db || !uid) return Promise.resolve(null);
    if (lectureRefusee) return profilEnCache(uid);
    return db.collection(COL).doc(uid).get().then(function (s) {
      var d = s.exists ? s.data() : null;
      // Pas encore de petite fiche (personne pas revenue depuis) : on regarde l'ancienne, rarement.
      if (!d) return profilEnCache(uid);
      return d;
    }).catch(function (e) {
      if (refus(e)) lectureRefusee = true;
      return profilEnCache(uid);
    });
  }

  // Écoute en direct (conversation ouverte, liste des discussions). Renvoie une fonction d'arrêt.
  function ecouter(uid, cb, cbErreur) {
    var db = fs(); if (!db || !uid) return function () {};
    var arret = null, fini = false;
    function ancienneEcoute() {
      if (fini) return;
      arret = db.collection('utilisateurs').doc(uid).onSnapshot(function (s) { cb(s.exists ? s.data() : null); }, cbErreur || function () {});
    }
    if (lectureRefusee) { ancienneEcoute(); }
    else {
      arret = db.collection(COL).doc(uid).onSnapshot(function (s) {
        if (s.exists) { cb(s.data()); return; }
        profilEnCache(uid).then(function (p) { if (!fini) cb(p); });
      }, function (e) {
        if (refus(e)) { lectureRefusee = true; ancienneEcoute(); }
        else if (cbErreur) cbErreur(e);
      });
    }
    return function () { fini = true; try { if (arret) arret(); } catch (e) {} };
  }

  window.ArPresence = { battre: battre, sortie: sortie, lire: lire, ecouter: ecouter, signalMs: signalMs, horsLigneMs: horsLigneMs, fusion: fusion };
})();
