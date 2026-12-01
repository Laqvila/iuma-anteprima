/* IUMA fx: sistema di movimento del sito (vanilla, nessuna dipendenza, ~8 KB).

   REGOLA D'ORO: questo file imposta SOLO attributi data-* e variabili CSS.
   Non cambia className, non crea né rimuove nodi, non tocca i testi: split in parole,
   cifre e segmenti sono già nell'HTML (React, a build time). Così l'idratazione è sicura.

   STATO GLOBALE (su <html>)
     data-fx="on"            impostato subito: gli stati iniziali nascosti esistono solo con fx=on
     data-motion="on|off"    off se: prefers-reduced-motion, localStorage['iuma-motion']==='off',
                             oppure URL con ?motion=off (utile per gli screenshot, non viene salvato).
     Con motion=off o senza JavaScript tutto è visibile nello stato finale (il CSS nasconde solo
     sotto html[data-fx="on"][data-motion="on"]).

   ATTRIBUTI (marcatura nell'HTML)
     data-reveal="up|fade|wipe|words"   all'ingresso nel viewport mette data-in="1".
                                        up = sale e appare, fade = solo opacità, wipe = clip-path
                                        da sinistra, words = titolo con parole .wm>span (--w) che salgono.
     data-reveal-group[="fade"]         i figli diretti ricevono --i (0,1,2...) per lo sfalsamento
                                        e vengono rivelati uno a uno (data-in su ogni figlio).
     data-meter                         come data-reveal, per barre/segmenti: il CSS riempie fino a
                                        --v (0..1, scritto nel markup) quando compare data-in.
     data-draw                          come data-reveal, per tracciati SVG (stroke-dashoffset).
     data-progress                      barra di lettura: --p = scroll/altezza pagina (0..1).
     data-header                        data-scrolled="1" dopo 24px di scroll.
     data-track                         --p (0..1): avanzamento dell'elemento nel viewport, per
                                        linee che si riempiono (passi, timeline).
     data-parallax                      --py (px, circa ±10) per un minimo spostamento verticale.
     data-console                       sequenza di verifica dell'hero: imposta data-stage 0..5 su
                                        un timer, in loop; in pausa fuori schermo o a tab nascosta.
                                        Stadi: 1 domanda, 2 risposta digitata, 3 scansione,
                                        4 evidenziazione + nota a margine, 5 verdetti + barra.
     data-motion-toggle                 pulsante che alterna data-motion e lo salva; aria-pressed
                                        = true quando le animazioni sono ferme. Contiene due span
                                        [data-when="on"] / [data-when="off"]: il CSS mostra quello giusto.

   Un solo ciclo rAF per tutto lo scroll, IntersectionObserver per le comparse, MutationObserver
   per le pagine che React monta dopo (navigazione client). Funziona anche nella copia offline. */
(function () {
  'use strict';
  if (window.__iumaFx) { return; }
  window.__iumaFx = 1;

  var doc = document;
  var root = doc.documentElement;
  var KEY = 'iuma-motion';
  var STAGES = [0, 500, 1700, 4300, 5300, 6900]; // ms di inizio degli stadi 0..5
  var CYCLE = 12400;                             // fine del ciclo (poi riparte da zero)

  function qa(sel) { return Array.prototype.slice.call(doc.querySelectorAll(sel)); }
  function clamp(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function store(get, val) {
    try { return get ? localStorage.getItem(KEY) : localStorage.setItem(KEY, val); } catch (e) { return null; }
  }

  /* ---- stato iniziale ---- */
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var off = (reduce && reduce.matches) || store(true) === 'off' || /[?&]motion=off/.test(location.search);
  root.setAttribute('data-fx', 'on');
  root.setAttribute('data-motion', off ? 'off' : 'on');

  function motionOn() { return root.getAttribute('data-motion') === 'on'; }

  function syncToggles() {
    var pressed = motionOn() ? 'false' : 'true';
    qa('[data-motion-toggle]').forEach(function (b) { b.setAttribute('aria-pressed', pressed); });
  }

  function setMotion(on, persist) {
    root.setAttribute('data-motion', on ? 'on' : 'off');
    if (persist) { store(false, on ? 'on' : 'off'); }
    syncToggles();
    consoles.forEach(function (c) { c.t = 0; c.el.setAttribute('data-stage', '0'); });
    schedule();
  }

  doc.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-motion-toggle]') : null;
    if (t) { setMotion(!motionOn(), true); }
  });
  if (reduce && reduce.addEventListener) {
    reduce.addEventListener('change', function () { if (reduce.matches) { setMotion(false, false); } });
  }

  /* ---- comparse (IntersectionObserver) ---- */
  var seen = [];
  var consoles = [];
  var io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var el = en.target;
        if (el.__fxConsole) { el.__fxConsole.vis = en.isIntersecting; return; }
        // Entra nel viewport oppure è già sopra (salto a un'ancora): mostralo.
        if (en.isIntersecting || en.boundingClientRect.top < 0) {
          el.setAttribute('data-in', '1');
          io.unobserve(el);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  }

  function mark(el) {
    if (seen.indexOf(el) !== -1) { return false; }
    seen.push(el);
    return true;
  }

  /* ---- scansione del DOM (anche dopo le navigazioni client) ---- */
  var tracks = [], parallax = [], progress = [], headers = [];
  function scan() {
    qa('[data-reveal-group]').forEach(function (g) {
      var n = g.children.length;
      if (g.__fxN === n) { return; }
      g.__fxN = n;
      for (var i = 0; i < n; i++) { g.children[i].style.setProperty('--i', i); }
    });
    qa('[data-reveal],[data-reveal-group]>*,[data-meter],[data-draw]').forEach(function (el) {
      if (!mark(el)) { return; }
      if (!io) { el.setAttribute('data-in', '1'); return; }
      // Già nel viewport al caricamento: mostra subito, senza aspettare il primo callback dell'observer.
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92 && r.bottom > 0) { el.setAttribute('data-in', '1'); } else { io.observe(el); }
    });
    qa('[data-console]').forEach(function (el) {
      if (!mark(el)) { return; }
      var c = { el: el, t: 0, vis: true, last: -1 };
      el.__fxConsole = c;
      consoles.push(c);
      if (io) { io.observe(el); }
    });
    seen = seen.filter(function (el) { return el.isConnected; });
    consoles = consoles.filter(function (c) { return c.el.isConnected; });
    tracks = qa('[data-track]');
    parallax = qa('[data-parallax]');
    progress = qa('[data-progress]');
    headers = qa('[data-header]');
    syncToggles();
    startClock();
    schedule();
  }

  /* ---- ciclo di scroll (un solo rAF) ---- */
  var queued = false;
  function schedule() {
    if (queued) { return; }
    queued = true;
    window.requestAnimationFrame(frame);
  }

  function frame() {
    queued = false;
    var vh = window.innerHeight || 1;
    var y = window.pageYOffset || root.scrollTop || 0;
    var max = Math.max(1, root.scrollHeight - vh);
    var on = motionOn();
    var i, r;

    // 1) letture
    var tr = tracks.map(function (el) { return el.getBoundingClientRect(); });
    var pr = on ? parallax.map(function (el) { return el.getBoundingClientRect(); }) : [];

    // 2) scritture
    headers.forEach(function (h) {
      var s = y > 24 ? '1' : '0';
      if (h.getAttribute('data-scrolled') !== s) { h.setAttribute('data-scrolled', s); }
    });
    progress.forEach(function (p) { p.style.setProperty('--p', clamp(y / max).toFixed(4)); });
    for (i = 0; i < tracks.length; i++) {
      r = tr[i];
      tracks[i].style.setProperty('--p', clamp((vh * 0.72 - r.top) / Math.max(1, r.height)).toFixed(4));
    }
    for (i = 0; i < pr.length; i++) {
      r = pr[i];
      if (r.bottom < -80 || r.top > vh + 80) { continue; }
      var k = ((r.top + r.height / 2 - vh / 2) / vh) * -10;
      parallax[i].style.setProperty('--py', k.toFixed(1) + 'px');
    }
  }

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);

  /* ---- console di verifica: orologio a 10 Hz, solo se serve ---- */
  var clock = null, lastTick = 0;
  function startClock() {
    if (clock || !consoles.length) { return; }
    lastTick = Date.now();
    clock = window.setInterval(tick, 100);
  }
  function tick() {
    var now = Date.now();
    var dt = Math.min(250, now - lastTick);
    lastTick = now;
    if (!consoles.length) { window.clearInterval(clock); clock = null; return; }
    if (!motionOn() || doc.hidden) { return; }
    consoles.forEach(function (c) {
      if (!c.vis) { return; }
      c.t += dt;
      if (c.t >= CYCLE) { c.t = 0; }
      var s = 0;
      for (var i = STAGES.length - 1; i >= 0; i--) { if (c.t >= STAGES[i]) { s = i; break; } }
      if (c.t >= CYCLE - 700) { s = 0; } // pausa vuota prima del nuovo giro
      if (s !== c.last) { c.last = s; c.el.setAttribute('data-stage', String(s)); }
    });
  }

  /* ---- avvio ---- */
  var mo = null, moTimer = 0;
  function watch() {
    if (!window.MutationObserver || !doc.body) { return; }
    mo = new MutationObserver(function () {
      window.clearTimeout(moTimer);
      moTimer = window.setTimeout(scan, 40);
    });
    mo.observe(doc.body, { childList: true, subtree: true });
  }

  function init() { scan(); watch(); }
  if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', init); } else { init(); }
})();
