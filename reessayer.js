/* reessayer.js — quand le réseau est faible.
   1. Un chargement qui dure trop (rond qui tourne, « Chargement… », page restée vide) :
      un petit message « La connexion est lente » et un bouton « Réessayer » apparaissent.
   2. Plus d'internet du tout : un bandeau discret le dit, et disparaît au retour du réseau.
   3. Dans l'Accueil : un onglet (page intérieure) qui ne s'ouvre pas reçoit aussi
      son bouton « Réessayer », qui recharge seulement cet onglet.
   Ne change rien au fonctionnement des pages quand le réseau va bien. */
(function () {
  if (window.__arReessayer) return; window.__arReessayer = true;
  var DELAI_MS = 15000, DELAI_ONGLET_MS = 20000, DELAI_PAGE_VIDE_MS = 20000;
  var CHARGEURS = '#feedLoading,#stLoading,#accChargement,#loading,#loader,#loadingScreen,#fpChargement,[data-ar-chargement]';
  var enHaut = (function () { try { return window.top === window; } catch (e) { return false; } })();
  function T(t) { try { return typeof window.TR === 'function' ? window.TR(t) : t; } catch (e) { return t; } }

  function style() {
    if (document.getElementById('arReessayerStyle')) return;
    var st = document.createElement('style'); st.id = 'arReessayerStyle';
    st.textContent =
      '.ar-lent{text-align:center;padding:14px 16px;font:600 13px/1.4 system-ui,-apple-system,Roboto,sans-serif;color:#777}' +
      '.ar-lent button{display:inline-block;margin-top:10px;padding:10px 22px;border:none;border-radius:999px;background:#e63224;color:#fff;font:700 14px system-ui,-apple-system,Roboto,sans-serif;cursor:pointer;box-shadow:0 4px 12px rgba(230,50,36,.25)}' +
      '.ar-lent-ov{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(244,244,247,.92);z-index:5}' +
      '#arHorsLigne{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483000;background:#222;color:#fff;padding:8px 16px;border-radius:999px;font:600 13px system-ui,-apple-system,Roboto,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);display:none;white-space:nowrap}';
    (document.head || document.documentElement).appendChild(st);
  }
  function boite(action) {
    var d = document.createElement('div'); d.className = 'ar-lent';
    d.innerHTML = '<div>📶 ' + T('La connexion est lente.') + '</div>';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = '↻ ' + T('Réessayer');
    b.onclick = function (e) { e.stopPropagation(); action(); };
    d.appendChild(b); return d;
  }
  function visible(el) {
    if (!el || !el.isConnected) return false;
    var cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && (el.offsetWidth > 0 || el.offsetHeight > 0);
  }

  // ── 1) Chargements trop longs dans la page ──
  var vusDepuis = new WeakMap();
  function surveillerChargeurs() {
    var maintenant = Date.now();
    document.querySelectorAll(CHARGEURS).forEach(function (el) {
      var aide = el.__arAide;
      if (!visible(el)) { vusDepuis.delete(el); if (aide) { aide.remove(); el.__arAide = null; } return; }
      if (!vusDepuis.has(el)) vusDepuis.set(el, maintenant);
      if (!aide && maintenant - vusDepuis.get(el) > DELAI_MS) {
        style();
        aide = boite(function () { location.reload(); });
        el.__arAide = aide;
        var pos = getComputedStyle(el).position;
        if (el.id === 'loadingScreen' || pos === 'fixed') { aide.style.cssText = 'position:fixed;left:0;right:0;bottom:12%;z-index:2147483000'; document.body.appendChild(aide); }
        else if (pos === 'absolute') { aide.style.cssText = 'position:absolute;left:0;right:0;top:60%;z-index:2147483000'; el.insertAdjacentElement('afterend', aide); }
        else el.insertAdjacentElement('afterend', aide);
      }
    });
  }
  // Page restée complètement vide (aucun texte, aucune image) : même bouton.
  var debut = Date.now(), aidePageVide = null;
  function surveillerPageVide() {
    if (!document.body || aidePageVide) return;
    if (Date.now() - debut < DELAI_PAGE_VIDE_MS) return;
    var texte = (document.body.innerText || '').replace(/\s+/g, '');
    if (texte.length > 3 || document.querySelector('img[src],video[src],canvas')) { debut = Infinity; return; }
    style();
    aidePageVide = boite(function () { location.reload(); });
    aidePageVide.style.cssText = 'position:fixed;left:0;right:0;top:35%;z-index:2147483000';
    document.body.appendChild(aidePageVide);
  }

  // ── 2) Plus d'internet ──
  function bandeau(horsLigne) {
    if (!enHaut || !document.body) return;
    style();
    var b = document.getElementById('arHorsLigne');
    if (!b) { b = document.createElement('div'); b.id = 'arHorsLigne'; document.body.appendChild(b); }
    b.textContent = '📵 ' + T('Pas de connexion internet');
    b.style.display = horsLigne ? 'block' : 'none';
  }
  window.addEventListener('offline', function () { bandeau(true); });
  window.addEventListener('online', function () { bandeau(false); });

  // ── 3) Onglets de l'Accueil qui ne s'ouvrent pas ──
  function suivreOnglet(ifr) {
    if (ifr.__arSuivi || !ifr.getAttribute('src')) return;
    ifr.__arSuivi = true;
    var charge = false, aide = null;
    ifr.addEventListener('load', function () { charge = true; if (aide) { aide.remove(); aide = null; } });
    setTimeout(function () {
      if (charge || !ifr.isConnected) return;
      var parent = ifr.parentElement; if (!parent) return;
      if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
      style();
      aide = document.createElement('div'); aide.className = 'ar-lent-ov';
      aide.appendChild(boite(function () {
        aide.remove(); aide = null; ifr.__arSuivi = false;
        var src = ifr.getAttribute('src'); ifr.setAttribute('src', 'about:blank');
        setTimeout(function () { ifr.setAttribute('src', src); suivreOnglet(ifr); }, 50);
      }));
      parent.appendChild(aide);
    }, DELAI_ONGLET_MS);
  }
  function brancherOnglets() {
    if (!enHaut || !document.body) return;
    document.querySelectorAll('iframe[data-src]').forEach(suivreOnglet);
    new MutationObserver(function (muts) {
      muts.forEach(function (m) { if (m.target.tagName === 'IFRAME' && m.target.hasAttribute('data-src')) suivreOnglet(m.target); });
    }).observe(document.body, { attributes: true, attributeFilter: ['src'], subtree: true });
  }

  function demarrer() {
    brancherOnglets();
    if (navigator.onLine === false) bandeau(true);
    setInterval(function () { try { surveillerChargeurs(); surveillerPageVide(); } catch (e) {} }, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
