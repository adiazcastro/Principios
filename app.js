(function () {
  'use strict';

  var D = window.Dots;
  var LS_KEY = 'principios.v1';
  var INTERVALS = [0, 1, 2, 4, 8, 16];      // días por caja (caja 1..5)
  var NEW_PER_DAY = 5, SESSION_MAX = 15;
  var MODE_LABEL = { recall: 'Recordar', spot_violation: 'Detectar la violación', apply: 'Aplicar' };
  var TYPE_LABEL = { law: 'Ley', heuristic: 'Heurística', principle: 'Principio', pattern: 'Patrón', component: 'Componente', accessibility: 'Accesibilidad', 'ai-pattern': 'IA y agentes' };
  var FAMILY_SHORT = { 'heuristics-nielsen': 'Nielsen', 'laws-ux': 'Leyes UX', 'principios-ui': 'Principios', 'patrones-ui': 'Patrones', 'componentes-ui': 'Componentes', 'accesibilidad': 'Accesibilidad', 'ia-ux': 'IA y agentes' };

  var ICON = {
    arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    mark: '<svg viewBox="0 0 24 24"><path d="M5 17L11 7M10 17l6-10M15 17l5-8"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>'
  };

  var DECK = { version: 'V01', families: [], cards: [], byId: {} };
  var S = loadState();
  var SESSION = null;
  var LIB = { q: '', fam: 'all' };
  var objectUrls = [];

  /* ---------- utils ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function today() { return ymd(new Date()); }
  function addDays(s, n) { var p = s.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2] + n); return ymd(d); }
  function dayDiff(a, b) { var pa = a.split('-'), pb = b.split('-'); return Math.round((new Date(+pb[0], +pb[1] - 1, +pb[2]) - new Date(+pa[0], +pa[1] - 1, +pa[2])) / 864e5); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  function loadState() {
    var base = { progress: {}, verified: {}, newToday: { d: '', n: 0 }, doneToday: { d: '', n: 0 }, streak: { last: '', n: 0 }, hideInstall: false };
    try { var raw = JSON.parse(localStorage.getItem(LS_KEY)); if (raw) { for (var k in raw) base[k] = raw[k]; } } catch (e) {}
    return base;
  }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) {} }

  /* ---------- data ---------- */
  function loadDeck() {
    return fetch('data/index.json').then(function (r) { return r.json(); }).then(function (idx) {
      DECK.version = idx.version || 'V01';
      return Promise.all(idx.files.map(function (f) {
        return fetch('data/' + f.file).then(function (r) { return r.json(); }).then(function (fam) { return { fam: fam, code: f.code }; });
      }));
    }).then(function (list) {
      list.forEach(function (it) {
        var fam = it.fam;
        DECK.families.push({ id: fam.family, title: fam.title, code: it.code, short: FAMILY_SHORT[fam.family] || fam.title.es, count: fam.cards.length });
        fam.cards.forEach(function (c, i) {
          c._code = it.code + '/' + pad2(i + 1);
          DECK.cards.push(c); DECK.byId[c.id] = c;
        });
      });
    });
  }

  /* ---------- scheduling ---------- */
  function isVerified(c) { return S.verified[c.id] !== undefined ? S.verified[c.id] : !!c.verified; }
  function queues() {
    var t = today();
    var due = DECK.cards.filter(function (c) { var p = S.progress[c.id]; return p && p.box > 0 && p.next <= t; })
      .sort(function (a, b) { return S.progress[a.id].next < S.progress[b.id].next ? -1 : 1; });
    var left = Math.max(0, NEW_PER_DAY - (S.newToday.d === t ? S.newToday.n : 0));
    var fresh = DECK.cards.filter(function (c) { return !S.progress[c.id]; }).slice(0, left);
    return { due: due, fresh: fresh };
  }
  function mastered() { return DECK.cards.filter(function (c) { var p = S.progress[c.id]; return p && p.box >= 4; }).length; }
  function cardOfDay() { var d = new Date(); var seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate(); return DECK.cards[seed % DECK.cards.length]; }

  function startSession(practice) {
    var q = queues(), ids;
    if (practice) ids = shuffle(DECK.cards).slice(0, 10).map(function (c) { return c.id; });
    else ids = q.due.concat(q.fresh).slice(0, SESSION_MAX).map(function (c) { return c.id; });
    SESSION = { queue: ids.map(function (id) { return { id: id, retry: false }; }), i: 0, revealed: false, hits: 0, misses: 0, practice: practice, total: ids.length };
  }

  function faceFor(card) {
    var p = S.progress[card.id] || { box: 0 };
    var want = p.box <= 1 ? 'recall' : (p.box <= 3 ? 'spot_violation' : 'apply');
    return card.review.filter(function (r) { return r.mode === want; })[0] || card.review[0];
  }
  function answerHTML(card, r) {
    if (r.mode === 'spot_violation') return '<div class="nm">' + esc(card.name.es) + '</div><p>' + esc(card.summary) + '</p>';
    var f = r.a;
    if (Array.isArray(card[f])) return '<p>Compara con tu propuesta:</p><ul>' + card[f].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    return '<div class="nm">' + esc(card.name.es) + '</div><p>' + esc(card[f] || card.summary) + '</p>';
  }

  function grade(hit) {
    var item = SESSION.queue[SESSION.i], card = DECK.byId[item.id], t = today();
    if (!item.retry) {
      var p = S.progress[card.id] || { box: 0, streak: 0, next: t };
      if (hit) { p.box = p.box === 0 ? 2 : Math.min(5, p.box + 1); p.streak = (p.streak || 0) + 1; }
      else { p.box = 1; p.streak = 0; }
      p.next = addDays(t, INTERVALS[p.box]); p.last = t;
      if (!S.progress[card.id]) { S.newToday = { d: t, n: (S.newToday.d === t ? S.newToday.n : 0) + 1 }; }
      S.progress[card.id] = p;
      S.doneToday = { d: t, n: (S.doneToday.d === t ? S.doneToday.n : 0) + 1 };
      if (S.streak.last !== t) { S.streak = { last: t, n: S.streak.last && dayDiff(S.streak.last, t) === 1 ? S.streak.n + 1 : 1 }; }
      save();
    }
    if (hit) SESSION.hits++; else { SESSION.misses++; if (!item.retry) SESSION.queue.push({ id: card.id, retry: true }); }
    SESSION.i++; SESSION.revealed = false;
  }

  /* ---------- views ---------- */
  function viewHome() {
    var q = queues(), n = q.due.length + q.fresh.length;
    var tod = cardOfDay(), m = mastered(), pct = Math.round(100 * m / DECK.cards.length);
    var txt = n
      ? (q.due.length + ' por repasar y ' + q.fresh.length + ' nuevas. Un repaso corto fija los principios.')
      : 'Estás al día. Practica un repaso extra o explora la biblioteca.';
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    var iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
    var install = (!standalone && iOS && !S.hideInstall)
      ? '<div class="install"><span>Instálala: toca Compartir y luego “Añadir a pantalla de inicio”.</span><button data-act="hide-install" aria-label="Cerrar aviso">×</button></div>' : '';
    return '<section class="panel">' +
      '<div class="hero home-hero"><div class="sphere" aria-hidden="true"></div>' +
      '<div><div class="hero-top">' + D.dotNum(n, { size: 12, label: n + ' tarjetas' }) +
      '<a class="btn-arrow" href="#/review' + (n ? '' : '/practice') + '" aria-label="' + (n ? 'Empezar repaso' : 'Practicar') + '">' + ICON.arrow + '</a></div>' +
      '<p class="hero-text">' + esc(txt) + '</p></div></div>' +
      '<a class="pill" href="#/card/' + tod.id + '"><span><small>Principio del día</small>' + esc(tod.name.es) + '</span><span class="ico">' + ICON.mark + '</span></a>' +
      '<div class="tiles">' +
      '<a class="tile" href="#/library"><p>' + DECK.cards.length + ' principios en ' + DECK.families.length + ' familias. Consulta, busca y suma tus ejemplos.</p>' + D.dotText('WIKI', { size: 5 }) + '</a>' +
      '<a class="tile" href="#/progress"><p>Dominio del mazo</p>' + D.dotText(pct + '%', { size: 5 }) + '</a>' +
      '</div></section>' + install;
  }

  function viewReview(practice) {
    if (!SESSION || SESSION.done || SESSION.practice !== practice || SESSION.stale) { startSession(practice); }
    var s = SESSION;
    var wrap = function (inner) { return '<section class="mc"><div class="mc-sphere" aria-hidden="true"></div><div class="mc-body">' + inner + '</div></section>'; };
    if (!s.total) {
      return wrap('<div class="mc-top"><span class="mc-count">00/00</span><a class="mc-x" href="#/" data-act="exit" aria-label="Salir del repaso"><svg viewBox="0 0 256 256" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg></a></div>' +
        '<div class="mc-done"><h2>Nada pendiente</h2><p>No hay tarjetas por repasar hoy.</p></div>' +
        '<div class="mc-actions"><a class="mc-btn no" href="#/">Volver</a><a class="mc-btn yes" href="#/review/practice">Practicar</a></div>');
    }
    if (s.i >= s.queue.length) {
      s.done = true;
      return wrap('<div class="mc-top"><span class="mc-count">OK</span><a class="mc-x" href="#/" data-act="exit" aria-label="Salir del repaso"><svg viewBox="0 0 256 256" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg></a></div>' +
        '<div class="mc-done"><h2>Sesión completa</h2><p>' + s.hits + ' aciertos y ' + s.misses + ' por reforzar.</p></div>' +
        '<div class="mc-actions"><a class="mc-btn yes" href="#/" style="flex-grow:1">Volver al inicio</a></div>');
    }
    var item = s.queue[s.i], card = DECK.byId[item.id], r = faceFor(card);
    var head = '<div class="mc-top"><span class="mc-count" aria-label="Tarjeta ' + (s.i + 1) + ' de ' + s.queue.length + '">' + pad2(s.i + 1) + '/' + pad2(s.queue.length) + '</span>' +
      '<a class="mc-x" href="#/" data-act="exit" aria-label="Salir del repaso"><svg viewBox="0 0 256 256" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg></a></div>';
    var mid = '<p class="mc-label">' + esc(MODE_LABEL[r.mode] || r.mode) + (item.retry ? ' · de nuevo' : '') + '</p><h2 class="mc-q">' + esc(r.q) + '</h2>';
    var body, actions;
    if (!s.revealed) {
      body = '';
      actions = '<div class="mc-actions"><button class="mc-btn" data-act="reveal">Mostrar respuesta</button></div>';
    } else {
      body = '<div class="mc-card">' + answerHTML(card, r) +
        '<div class="mc-aex"><span>Ejemplo de aplicación</span><p>' + esc(card.application_example || '') + '</p></div>' +
        '<a class="mc-more" href="#/card/' + card.id + '">Ver tarjeta completa</a></div>';
      actions = '<div class="mc-actions"><button class="mc-btn no" data-act="miss">Otra vez</button><button class="mc-btn yes" data-act="hit">Lo sabía</button></div>';
    }
    return wrap(head + mid + body + actions);
  }

  function viewLibrary() {
    var chips = '<button class="chip' + (LIB.fam === 'all' ? ' on' : '') + '" data-fam="all">Todas</button>' +
      DECK.families.map(function (f) { return '<button class="chip' + (LIB.fam === f.id ? ' on' : '') + '" data-fam="' + f.id + '">' + esc(f.short) + '</button>'; }).join('');
    return '<section class="panel"><div class="screen-title"><div><p class="eyebrow">Biblioteca</p>' + D.dotNum(DECK.cards.length, { size: 8 }) + '</div></div>' +
      '<input id="q" class="search" type="search" placeholder="Buscar principio, tag o idea" value="' + esc(LIB.q) + '" aria-label="Buscar">' +
      '<div class="chips" id="chips">' + chips + '</div><div class="list" id="lib-list">' + libList() + '</div></section>';
  }
  function libList() {
    var q = LIB.q.trim().toLowerCase();
    var items = DECK.cards.filter(function (c) {
      if (LIB.fam !== 'all' && c.family !== LIB.fam) return false;
      if (!q) return true;
      return (c.name.es + ' ' + c.name.en + ' ' + c.summary + ' ' + c.tags.join(' ')).toLowerCase().indexOf(q) > -1;
    });
    if (!items.length) return '<p class="empty">Sin resultados.</p>';
    return items.map(function (c) {
      var p = S.progress[c.id];
      return '<a class="row" href="#/card/' + c.id + '"><span class="code">' + D.dotText(c._code, { size: 3, label: c._code }) + '</span>' +
        '<span class="t"><b>' + esc(c.name.es) + '</b><span>' + esc(TYPE_LABEL[c.type] || c.type) + (p ? ' · caja ' + p.box : ' · nueva') + '</span></span>' +
        '<span class="go">' + ICON.arrow + '</span></a>';
    }).join('');
  }

  function reveal(title, showLabel, hideLabel, inner) {
    return '<div class="tile sect reveal"><h3>' + title + '</h3><div class="rv-body" hidden>' + inner + '</div>' +
      '<button class="rv-btn" data-act="toggle" aria-expanded="false" data-show="' + showLabel + '" data-hide="' + hideLabel + '">' + showLabel + '</button></div>';
  }

  function viewCard(id) {
    var c = DECK.byId[id];
    if (!c) return '<section class="panel"><p class="empty">No encontré esa tarjeta.</p><a class="btn" href="#/library">Biblioteca</a></section>';
    var v = isVerified(c);
    var rel = c.related.filter(function (r) { return DECK.byId[r]; }).map(function (r) { return '<a class="chip" href="#/card/' + r + '">' + esc(DECK.byId[r].name.es) + '</a>'; }).join('');
    return '<a class="back" href="#/library">' + ICON.back.replace('<svg', '<svg width="18" height="18" style="fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"') + ' Biblioteca</a>' +
      '<section class="panel">' +
      '<div class="tile detail-hero">' + D.dotText(c._code, { size: 6, label: c._code }) + '<h1>' + esc(c.name.es) + '</h1><p class="eyebrow" style="margin-top:6px">' + esc(c.name.en) + ' · ' + esc(TYPE_LABEL[c.type] || c.type) + '</p></div>' +
      reveal('Definición', 'Mostrar definición', 'Ocultar definición', '<p class="lead">' + esc(c.summary) + '</p><p>' + esc(c.explanation) + '</p>') +
      reveal('Ejemplo de aplicación', 'Mostrar ejemplo', 'Ocultar ejemplo', '<p>' + esc(c.application_example || '') + '</p>') +
      '<div class="tile sect"><h3>Cuándo aplicarlo</h3><p>' + esc(c.when_to_apply) + '</p></div>' +
      '<div class="tile sect"><h3>Cómo aplicarlo</h3><ul>' + c.how_to_apply.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="tile sect warn"><h3>Violación común</h3><p>' + esc(c.common_violation) + '</p></div>' +
      '<div class="tile sect audit"><h3>Pregunta de auditoría</h3><p>' + esc(c.audit_check) + '</p></div>' +
      '<div class="tile sect"><h3>Mis ejemplos</h3><div class="ex-grid" id="ex-grid"></div><div class="addrow">' +
      '<label>+ Bueno<input type="file" accept="image/*" data-ex="good"></label><label>+ Malo<input type="file" accept="image/*" data-ex="bad"></label></div></div>' +
      (rel ? '<div class="tile sect"><h3>Relacionadas</h3><div class="tagrow">' + rel + '</div></div>' : '') +
      '<div class="tile sect"><h3>Etiquetas</h3><div class="tagrow">' + c.tags.map(function (t) { return '<span class="chip line">' + esc(t) + '</span>'; }).join('') + '</div></div>' +
      (c.verification ? '<div class="tile sect"><h3>Verificación</h3><p style="font-size:15px;line-height:22px">' + (c.verification.status === 'verificada' ? 'Verificada' : 'Verificación parcial') + ' el ' + esc(c.verification.checked) + ' contra ' + esc(c.verification.against) + '.</p><p class="srcline" style="margin-top:6px">' + esc(c.verification.note) + '</p><a class="chip line" style="display:inline-block;margin-top:10px" href="' + esc(c.verification.url) + '" target="_blank" rel="noopener">Abrir fuente oficial</a></div>' : '') +
      '<div class="tile verify"><span class="srcline">Fuente: ' + esc(c.verification ? c.verification.against : c.source.author) + (!c.verification && c.source.year ? ', ' + c.source.year : '') + '<br>' + (v ? 'Verificada por ti' : (c.verification ? (c.verification.status === 'verificada' ? 'Verificada contra fuente oficial' : 'Verificación parcial') : 'Sin verificar')) + (c.confidence ? ' · Confianza ' + (c.verification ? '' : 'en tu base: ') + ({alta:'alta',media:'media',baja:'baja',sin_dato:'sin dato'}[c.confidence] || c.confidence) : '') + '</span>' +
      '<button class="btn small ghost" style="color:var(--ink)" data-act="verify" data-id="' + c.id + '">' + (v ? 'Quitar verificación' : 'Marcar verificada') + '</button></div>' +
      '</section>';
  }

  function viewProgress() {
    var t = DECK.cards.length, counts = [0, 0, 0, 0, 0, 0];
    DECK.cards.forEach(function (c) { var p = S.progress[c.id]; counts[p ? p.box : 0]++; });
    var pct = Math.round(100 * mastered() / t), td = today();
    var labels = ['Nuevas', 'Caja 1', 'Caja 2', 'Caja 3', 'Caja 4', 'Caja 5'];
    var rows = counts.map(function (n, b) {
      var ds = ''; for (var i = 0; i < t; i++) ds += '<i class="' + (i < n ? 'f' : '') + '"></i>';
      return '<div class="boxrow"><span class="lab">' + labels[b] + '</span><span class="ds">' + ds + '</span><span class="n">' + n + '</span></div>';
    }).join('');
    var verified = DECK.cards.filter(isVerified).length;
    var streak = S.streak.last && dayDiff(S.streak.last, td) <= 1 ? S.streak.n : 0;
    return '<section class="panel dark prog"><div class="hero" style="min-height:300px"><div class="sphere side" aria-hidden="true"></div>' +
      '<div><p class="eyebrow">Dominio del mazo</p><div style="margin-top:12px">' + D.dotText(pct + '%', { size: 11 }) + '</div>' +
      '<p style="font-size:15px;color:rgba(255,255,255,.7);margin-top:14px;max-width:11em">Una tarjeta cuenta como dominada desde la caja 4.</p></div></div>' +
      '<div class="tile">' + rows + '</div></section>' +
      '<section class="panel" style="margin-top:10px"><div class="stats">' +
      '<div class="tile stat"><b>' + (S.doneToday.d === td ? S.doneToday.n : 0) + '</b><span>repasadas hoy</span></div>' +
      '<div class="tile stat"><b>' + streak + '</b><span>días seguidos</span></div>' +
      '<div class="tile stat"><b>' + t + '</b><span>tarjetas</span></div>' +
      '<div class="tile stat"><b>' + verified + '/' + t + '</b><span>verificadas</span></div></div>' +
      '<div class="row2" style="grid-template-columns:1fr 1fr"><button class="btn small ghost" style="color:var(--ink);width:100%" data-act="export">Exportar</button>' +
      '<button class="btn small ghost" style="color:var(--ink);width:100%" data-act="reset">Reiniciar</button></div>' +
      '<p class="srcline" style="padding:2px 6px 4px">App v1.3.0 · Mazo ' + esc(DECK.version) + ' · tu progreso vive en este dispositivo.</p></section>';
  }

  /* ---------- examples (IndexedDB) ---------- */
  var db;
  function openDB() {
    if (db) return Promise.resolve(db);
    return new Promise(function (res, rej) {
      var rq = indexedDB.open('principios-db', 1);
      rq.onupgradeneeded = function () { var st = rq.result.createObjectStore('examples', { keyPath: 'id', autoIncrement: true }); st.createIndex('cardId', 'cardId'); };
      rq.onsuccess = function () { db = rq.result; res(db); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function exList(cardId) { return openDB().then(function (d) { return new Promise(function (res) { var rq = d.transaction('examples').objectStore('examples').index('cardId').getAll(cardId); rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { res([]); }; }); }).catch(function () { return []; }); }
  function exAdd(rec) { return openDB().then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction('examples', 'readwrite'); tx.objectStore('examples').add(rec); tx.oncomplete = res; tx.onerror = rej; }); }); }
  function exDel(id) { return openDB().then(function (d) { return new Promise(function (res) { var tx = d.transaction('examples', 'readwrite'); tx.objectStore('examples').delete(id); tx.oncomplete = res; }); }); }
  function shrink(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var m = 1400, k = Math.min(1, m / Math.max(img.width, img.height));
        var cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? res(b) : rej(); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(); };
      img.src = url;
    });
  }
  function renderExamples(cardId) {
    var grid = $('#ex-grid'); if (!grid) return;
    exList(cardId).then(function (list) {
      objectUrls.forEach(URL.revokeObjectURL); objectUrls = [];
      if (!list.length) { grid.innerHTML = '<p class="srcline" style="grid-column:1/-1">Aún no hay ejemplos. Agrega capturas buenas y malas de este principio.</p>'; return; }
      grid.innerHTML = list.map(function (e) {
        var u = URL.createObjectURL(e.blob); objectUrls.push(u);
        return '<button class="ex" data-act="open-ex" data-id="' + e.id + '" data-url="' + u + '" aria-label="Ver ejemplo ' + (e.kind === 'good' ? 'bueno' : 'malo') + '"><img src="' + u + '" alt=""><span class="k ' + e.kind + '">' + (e.kind === 'good' ? 'Bueno' : 'Malo') + '</span></button>';
      }).join('');
    });
  }

  /* ---------- router ---------- */
  function route() {
    var h = (location.hash || '#/').replace(/^#/, '').split('/').filter(Boolean);
    var app = $('#app'), html = '', focus = false, tab = 'home';
    if (h[0] === 'review') { html = viewReview(h[1] === 'practice'); focus = true; }
    else if (h[0] === 'library') { html = viewLibrary(); tab = 'library'; }
    else if (h[0] === 'card') { html = viewCard(h[1]); tab = 'library'; }
    else if (h[0] === 'progress') { html = viewProgress(); tab = 'progress'; }
    else { html = viewHome(); }
    if (h[0] !== 'review' && SESSION) { SESSION.stale = SESSION.done || SESSION.stale; }
    app.innerHTML = html;
    document.body.classList.toggle('focus', focus);
    document.documentElement.classList.toggle('focus', focus);
    var tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.setAttribute('content', focus ? '#121212' : '#f4f4f4');
    $$('#tabs a').forEach(function (a) { if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    afterRender();
    if (h[0] === 'card') renderExamples(h[1]);
    window.scrollTo(0, 0);
  }
  function afterRender() {
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-fam]');
    if (chip) { LIB.fam = chip.dataset.fam; $$('#chips .chip').forEach(function (c) { c.classList.toggle('on', c.dataset.fam === LIB.fam); }); $('#lib-list').innerHTML = libList(); return; }
    var b = e.target.closest('[data-act]'); if (!b) return;
    var a = b.dataset.act;
    if (a === 'exit') { SESSION = null; return; }
    if (a === 'toggle') {
      var box = b.closest('.reveal'), body = $('.rv-body', box), open = body.hidden;
      body.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.textContent = open ? b.dataset.hide : b.dataset.show; return;
    }
    if (a === 'reveal') { SESSION.revealed = true; route(); }
    else if (a === 'hit') { grade(true); route(); }
    else if (a === 'miss') { grade(false); route(); }
    else if (a === 'hide-install') { S.hideInstall = true; save(); route(); }
    else if (a === 'verify') { var c = DECK.byId[b.dataset.id]; S.verified[c.id] = !isVerified(c); save(); route(); }
    else if (a === 'open-ex') {
      var ov = $('#overlay'); ov.dataset.id = b.dataset.id; ov.querySelector('.img').style.backgroundImage = 'url(' + b.dataset.url + ')'; ov.classList.add('on');
    }
    else if (a === 'close-ov') { $('#overlay').classList.remove('on'); }
    else if (a === 'del-ex') {
      var id = +$('#overlay').dataset.id; $('#overlay').classList.remove('on');
      exDel(id).then(function () { var h = location.hash.split('/'); renderExamples(h[2]); });
    }
    else if (a === 'export') {
      var blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }), u = URL.createObjectURL(blob), l = document.createElement('a');
      l.href = u; l.download = 'principios-progreso-' + today() + '.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    }
    else if (a === 'reset') { if (confirm('¿Reiniciar todo el progreso de repaso? Tus ejemplos no se borran.')) { S = loadState(); S.progress = {}; S.verified = {}; S.newToday = { d: '', n: 0 }; S.doneToday = { d: '', n: 0 }; S.streak = { last: '', n: 0 }; save(); SESSION = null; route(); } }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'q') { LIB.q = e.target.value; $('#lib-list').innerHTML = libList(); } });
  document.addEventListener('change', function (e) {
    var inp = e.target.closest('input[data-ex]'); if (!inp || !inp.files[0]) return;
    var cardId = location.hash.split('/')[2], kind = inp.dataset.ex, file = inp.files[0];
    shrink(file).then(function (blob) { return exAdd({ cardId: cardId, kind: kind, blob: blob, at: Date.now() }); }).then(function () { renderExamples(cardId); }).catch(function () { alert('No pude guardar esa imagen.'); });
    inp.value = '';
  });
  window.addEventListener('hashchange', route);

  /* ---------- boot ---------- */
  loadDeck().then(function () {
    route();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { navigator.serviceWorker.register('sw.js').catch(function () {}); }
  }).catch(function () { $('#app').innerHTML = '<section class="panel"><p class="empty">No pude cargar el mazo. Revisa la conexión y vuelve a abrir.</p></section>'; });
})();
