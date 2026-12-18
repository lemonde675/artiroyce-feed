/* ArtiRoyce — video-sans-icone.js
   Dans l'application Android, une vidéo pas encore chargée affiche une grosse
   icône ▶ grise (image par défaut d'Android). Ce script la remplace par une
   image d'attente invisible, uniquement dans l'application installée :
   - pendant le chargement : fond habituel au lieu de l'icône ;
   - dès que la vidéo a une image : l'image d'attente est retirée, donc les
     aperçus (première image de la vidéo) restent visibles comme avant.
   Les vidéos qui ont déjà leur propre image d'attente ne sont pas touchées. */
(function () {
  'use strict';
  if (window.__arVideoSansIcone) return;
  window.__arVideoSansIcone = true;

  var dansAppli = /ArtiRoyceApp/.test(navigator.userAgent || '') ||
    !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if (!dansAppli) return;

  var VIDE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var MARQUE = 'data-ar-attente';

  function poser(v) {
    try {
      if (!v || v.tagName !== 'VIDEO') return;
      var p = v.getAttribute('poster');
      if (p && !v.hasAttribute(MARQUE)) return; // vraie image d'attente : on n'y touche pas
      if (v.readyState >= 2) { retirer(v); return; } // déjà une image à montrer
      if (p !== VIDE) v.setAttribute('poster', VIDE);
      v.setAttribute(MARQUE, '1');
    } catch (e) {}
  }
  function retirer(v) {
    try {
      if (v.hasAttribute(MARQUE)) {
        if (v.getAttribute('poster') === VIDE) v.removeAttribute('poster');
        v.removeAttribute(MARQUE);
      }
    } catch (e) {}
  }
  function parcourir(n) {
    if (!n || n.nodeType !== 1) return;
    if (n.tagName === 'VIDEO') poser(n);
    else if (n.getElementsByTagName) {
      var l = n.getElementsByTagName('video');
      for (var i = 0; i < l.length; i++) poser(l[i]);
    }
  }

  // Changement de vidéo dans le même lecteur : on remet l'image d'attente.
  ['emptied', 'loadstart'].forEach(function (t) {
    document.addEventListener(t, function (e) { poser(e.target); }, true);
  });
  // La vidéo a une image : on retire l'image d'attente.
  ['loadeddata', 'playing'].forEach(function (t) {
    document.addEventListener(t, function (e) { if (e.target && e.target.tagName === 'VIDEO') retirer(e.target); }, true);
  });

  // Vidéos ajoutées à la page.
  try {
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var a = muts[i].addedNodes;
        for (var j = 0; j < a.length; j++) parcourir(a[j]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  // Vidéos déjà présentes.
  parcourir(document.documentElement);
  document.addEventListener('DOMContentLoaded', function () { parcourir(document.documentElement); });
})();
