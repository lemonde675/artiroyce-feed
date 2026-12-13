/* ArtiRoyce — « Qui a aimé ? »
   Un appui sur le compteur de réactions d'une publication ouvre une fenêtre
   avec les personnes qui ont réagi, chacune avec son emoji dans sa couleur.
   Utilisé par : Actualités (publications), Offres (offres), Fil Presse (fil_presse).
   Lecture seule : rien n'est écrit dans la base.
   Appel : ArQuiAime.ouvrir('publications', idPublication) */
(function () {
  'use strict';
  if (window.ArQuiAime) return;

  function TRq(t, v) {
    if (window.trApp) return window.trApp(t, v);
    if (v) for (var k in v) t = t.split('{' + k + '}').join(v[k]);
    return t;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Couleur de chaque réaction (mêmes teintes que les boutons « J'aime » des pages).
  var COULEURS = {
    '❤️': '#e0245e', '👍': '#1877f2', '😮': '#f7b928', '😂': '#f7b928',
    '😢': '#f7b928', '🔥': '#f0651e', '🙏': '#8e44ad'
  };
  function couleur(e) { return COULEURS[e] || '#65676b'; }
  function teinte(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  var PALETTE = ['#e63224', '#27a945', '#1a5276', '#8e44ad', '#d35400', '#16a085', '#c0392b', '#2980b9'];
  function couleurNom(nom) {
    var h = 0; nom = String(nom || '?');
    for (var i = 0; i < nom.length; i++) h = (h * 31 + nom.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  var CSS = ''
    + '#arQaOv{position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .18s}'
    + '#arQaOv.on{opacity:1}'
    + '#arQaOv .qa-box{background:#fff;width:100%;max-width:520px;max-height:78vh;border-radius:20px 20px 0 0;display:flex;flex-direction:column;transform:translateY(30px);transition:transform .2s;font-family:inherit;padding-bottom:env(safe-area-inset-bottom)}'
    + '#arQaOv.on .qa-box{transform:none}'
    + '#arQaOv .qa-poignee{width:40px;height:4px;border-radius:4px;background:#d6d9de;margin:9px auto 2px}'
    + '#arQaOv .qa-tete{display:flex;align-items:center;justify-content:space-between;padding:8px 16px 6px}'
    + '#arQaOv .qa-titre{font-size:16px;font-weight:800;color:#111}'
    + '#arQaOv .qa-x{border:none;background:#f0f2f5;width:32px;height:32px;border-radius:50%;font-size:15px;color:#444;cursor:pointer}'
    + '#arQaOv .qa-filtres{display:flex;gap:7px;overflow-x:auto;padding:4px 16px 10px;border-bottom:1px solid #eef0f3;scrollbar-width:none}'
    + '#arQaOv .qa-filtres::-webkit-scrollbar{display:none}'
    + '#arQaOv .qa-f{flex-shrink:0;display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;border:1.5px solid #e4e6eb;background:#fff;font-size:13.5px;font-weight:700;color:#444;cursor:pointer}'
    + '#arQaOv .qa-f.on{background:#111;border-color:#111;color:#fff}'
    + '#arQaOv .qa-liste{overflow-y:auto;padding:4px 0 10px;-webkit-overflow-scrolling:touch}'
    + '#arQaOv .qa-l{display:flex;align-items:center;gap:12px;padding:9px 16px;cursor:pointer}'
    + '#arQaOv .qa-l:active{background:#f5f6f8}'
    + '#arQaOv .qa-av{position:relative;width:44px;height:44px;flex-shrink:0}'
    + '#arQaOv .qa-av img,#arQaOv .qa-av .qa-ini{width:44px;height:44px;border-radius:50%;object-fit:cover;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:17px}'
    + '#arQaOv .qa-em{position:absolute;right:-4px;bottom:-4px;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;border:2px solid #fff}'
    + '#arQaOv .qa-nom{flex:1;min-width:0;font-size:14.5px;font-weight:700;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '#arQaOv .qa-pas{flex-shrink:0;display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;font-size:16px;border:1.5px solid}'
    + '#arQaOv .qa-vide{padding:28px 16px;text-align:center;color:#8e8e8e;font-size:14px}';

  var etat = null;

  // Profil à ouvrir une fois la fenêtre refermée (après le retour d'historique),
  // pour que la touche retour du profil ramène exactement là où on était.
  var profilEnAttente = null, minuteurProfil = null;
  function lancerProfil() {
    var uid = profilEnAttente; profilEnAttente = null;
    if (minuteurProfil) { clearTimeout(minuteurProfil); minuteurProfil = null; }
    if (uid && typeof window.__voirProfil === 'function') window.__voirProfil(uid);
  }

  function fermer(depuisRetour) {
    var ov = document.getElementById('arQaOv');
    if (!ov) return;
    var avaitHisto = etat && etat.histo;
    etat = null;
    ov.classList.remove('on');
    setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 200);
    if (avaitHisto && !depuisRetour) {
      try { history.back(); } catch (e) { lancerProfil(); }
      if (profilEnAttente) minuteurProfil = setTimeout(lancerProfil, 700); // secours
    } else if (profilEnAttente) lancerProfil();
  }
  window.addEventListener('popstate', function () {
    if (etat) { fermer(true); return; }
    if (profilEnAttente) lancerProfil();
  });

  function afficherListe() {
    var ov = document.getElementById('arQaOv');
    if (!ov || !etat) return;
    var gens = etat.gens, filtre = etat.filtre;
    var compte = {};
    gens.forEach(function (g) { compte[g.emoji] = (compte[g.emoji] || 0) + 1; });
    var emojis = Object.keys(compte).sort(function (a, b) { return compte[b] - compte[a]; });
    var f = '<button class="qa-f' + (filtre ? '' : ' on') + '" data-f="">' + esc(TRq('Tout')) + ' ' + gens.length + '</button>';
    emojis.forEach(function (e) {
      f += '<button class="qa-f' + (filtre === e ? ' on' : '') + '" data-f="' + esc(e) + '">' + esc(e) + ' ' + compte[e] + '</button>';
    });
    ov.querySelector('.qa-filtres').innerHTML = f;
    var visibles = filtre ? gens.filter(function (g) { return g.emoji === filtre; }) : gens;
    ov.querySelector('.qa-liste').innerHTML = visibles.length ? visibles.map(function (g) {
      var c = couleur(g.emoji);
      var av = g.photo
        ? '<img src="' + esc(g.photo) + '" alt="">'
        : '<div class="qa-ini" style="background:' + couleurNom(g.nom) + '">' + esc((g.nom || '?').trim().charAt(0).toUpperCase()) + '</div>';
      return '<div class="qa-l" data-uid="' + esc(g.uid) + '">'
        + '<div class="qa-av">' + av + '<span class="qa-em" style="background:' + teinte(c, .18) + '">' + esc(g.emoji) + '</span></div>'
        + '<div class="qa-nom">' + esc(g.nom) + '</div>'
        + '<span class="qa-pas" style="background:' + teinte(c, .1) + ';border-color:' + teinte(c, .45) + '">' + esc(g.emoji) + '</span>'
        + '</div>';
    }).join('') : '<div class="qa-vide">' + esc(TRq('Aucune réaction pour l\'instant.')) + '</div>';
  }

  function ouvrir(collection, id) {
    if (!collection || !id || !window.firebase || !firebase.firestore) return;
    if (etat) fermer();
    if (!document.getElementById('arQaCss')) {
      var st = document.createElement('style'); st.id = 'arQaCss'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    var ov = document.createElement('div');
    ov.id = 'arQaOv';
    ov.setAttribute('translate', 'no');
    ov.innerHTML = '<div class="qa-box" role="dialog">'
      + '<div class="qa-poignee"></div>'
      + '<div class="qa-tete"><span class="qa-titre">' + esc(TRq('Réactions')) + '</span><button class="qa-x" aria-label="Fermer">✕</button></div>'
      + '<div class="qa-filtres"></div>'
      + '<div class="qa-liste"><div class="qa-vide">' + esc(TRq('Chargement…')) + '</div></div>'
      + '</div>';
    document.body.appendChild(ov);
    requestAnimationFrame(function () { ov.classList.add('on'); });

    var moi = { histo: false, gens: [], filtre: '' };
    etat = moi;
    try { history.pushState({ arQuiAime: 1 }, ''); moi.histo = true; } catch (e) {}

    ov.addEventListener('click', function (ev) {
      if (ev.target === ov || ev.target.closest('.qa-x')) { fermer(); return; }
      var b = ev.target.closest('.qa-f');
      if (b) { moi.filtre = b.getAttribute('data-f') || ''; afficherListe(); return; }
      var l = ev.target.closest('.qa-l');
      if (l) {
        profilEnAttente = l.getAttribute('data-uid') || null;
        fermer();
      }
    });

    var db = firebase.firestore();
    db.collection(collection).doc(id).collection('reactions').get().then(function (snap) {
      var reac = [];
      snap.forEach(function (d) {
        var x = d.data() || {};
        var t = x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0;
        reac.push({ uid: x.uid || d.id, emoji: x.emoji || '❤️', t: t, nom: x.nom || '', photo: x.photo || null });
      });
      reac.sort(function (a, b) { return b.t - a.t; });
      return Promise.all(reac.slice(0, 300).map(function (r) {
        return db.collection('utilisateurs').doc(r.uid).get().then(function (u) {
          var d = u.exists ? u.data() : {};
          var nom = ((d.prenom || '') + (d.nomFamille ? ' ' + d.nomFamille : '')).trim() || d.nom || r.nom || TRq('Utilisateur');
          return { uid: r.uid, emoji: r.emoji, nom: nom, photo: d.photoAvatar || r.photo || null };
        }).catch(function () {
          return { uid: r.uid, emoji: r.emoji, nom: r.nom || TRq('Utilisateur'), photo: r.photo };
        });
      }));
    }).then(function (gens) {
      if (etat !== moi) return;
      moi.gens = gens; afficherListe();
    }).catch(function (e) {
      console.error('Qui a aimé — lecture impossible :', e);
      if (etat !== moi) return;
      ov.querySelector('.qa-liste').innerHTML = '<div class="qa-vide">' + esc(TRq('Impossible de charger les réactions.')) + '</div>';
    });
  }

  window.ArQuiAime = { ouvrir: ouvrir, fermer: function () { fermer(); } };
})();
