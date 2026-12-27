/* Mijote — interface */
var App = (function () {
  'use strict';
  var N = window.Native, P = window.Parse;
  var $ = function (s) { return document.querySelector(s); };
  function load(k, d) { try { return JSON.parse(N.read(k)) || d; } catch (e) { return d; } }

  var S = Object.assign({ theme: 'auto', zoom: 1, voice: false }, load('reglages', {}));
  var R = load('recettes', null), C = load('encours', {}), L = load('courses', []);
  var timers = [], stack = [{ v: 'home' }], q = '', term = '', draft = null, ringing = null, imgV = {};

  if (!R) {
    R = [{ id: 'crepes1', title: 'Crêpes toutes simples', img: '', servings: 4, prep: 600, cook: 1500, total: 5700, cat: 'Dessert', url: '', src: 'Recette d’exemple', note: 'Trop épaisse après le repos ? Ajoute un filet de lait.', made: 0, added: Date.now(),
      ings: ['250 g de farine', '4 œufs', '50 cl de lait', '50 g de beurre fondu', '1 pincée de sel', '1 cuillère à soupe d’huile'],
      steps: [{ t: 'Verse la farine et le sel dans un saladier, puis creuse un puits au centre.', s: 'La pâte' }, { t: 'Casse les œufs dans le puits et mélange en partant du centre. Ajoute le lait petit à petit pour éviter les grumeaux.', s: 'La pâte' }, { t: 'Incorpore le beurre fondu, couvre et laisse reposer la pâte 1 heure.', s: 'La pâte' }, { t: 'Fais chauffer une poêle légèrement huilée à feu vif pendant 2 minutes.', s: 'La cuisson' }, { t: 'Verse une louche de pâte et cuis environ 1 min 30 : les bords doivent se décoller.', s: 'La cuisson' }, { t: 'Retourne la crêpe et laisse-la dorer 45 secondes. Recommence jusqu’au bout de la pâte.', s: 'La cuisson' }] }];
    saveR();
  }
  function saveR() { N.write('recettes', JSON.stringify(R)); }
  function saveC() { N.write('encours', JSON.stringify(C)); }
  function saveL() { N.write('courses', JSON.stringify(L)); }
  function saveS() { N.write('reglages', JSON.stringify(S)); }

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function get(id) { return R.filter(function (r) { return r.id === id; })[0]; }
  function dur(s) {
    if (!s) return '';
    if (s < 60) return s + ' s';
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    if (h) return h + ' h' + (m ? ' ' + (m < 10 ? '0' : '') + m : '');
    return m + ' min' + (x ? ' ' + x : '');
  }
  function digits(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    function z(n) { return (n < 10 ? '0' : '') + n; }
    return h ? h + ':' + z(m) + ':' + z(x) : m + ':' + z(x);
  }
  function left(t) { return t.state === 'pause' ? t.left : t.end - Date.now(); }

  var I = { book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M19 19v2H6', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', cart: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', ok: 'M5 13l4 4 10-10', x: 'M6 6l12 12M18 6L6 18', edit: 'M4 20h4L19 9l-4-4L4 16z', say: 'M4 10v4h4l5 4V6L8 10zM17 9a4 4 0 0 1 0 6', time: 'M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 11v3l2 2M10 3h4', list: 'M4 6h16M4 12h16M4 18h10', go: 'M9 5l7 7-7 7' };
  function ico(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + I[n] + '"/></svg>'; }
  function ib(act, icon, label, x) { return '<button class="ico" data-a="' + act + '" aria-label="' + label + '"' + (x || '') + '>' + ico(icon) + '</button>'; }
  function pic(r) { return esc((r.title || '?')[0].toUpperCase()) + (r.pic ? '<img alt="" src="img/' + esc(r.id) + '.jpg?' + (imgV[r.id] || 0) + '">' : ''); }
  function toast(t, ms) { var e = $('#toast'); e.textContent = t; e.className = 'show'; clearTimeout(toast.h); toast.h = setTimeout(function () { e.className = ''; }, ms || 2600); }
  function sheet(h) { $('#layer').innerHTML = h; }
  function top() { return stack[stack.length - 1]; }
  function go(v, x) { stack.push(Object.assign({ v: v }, x)); render(true); }
  function tab(v) { stack = [{ v: v }]; render(true); }
  function back() {
    if (ringing) return true;
    if ($('#layer').innerHTML) { sheet(''); return true; }
    if (top().v === 'edit' && dirty()) { askLeave(); return true; }
    if (stack.length > 1) { stack.pop(); N.hush(); render(true); return true; }
    if (top().v !== 'home') { tab('home'); return true; }
    return false;
  }
  function factor(r) { var c = C[r.id]; return (c && c.n ? c.n : r.want || r.servings) / r.servings; }

  /* ---------- Écrans ---------- */
  var V = {};
  V.home = function () {
    var live = R.filter(function (r) { return C[r.id]; }).sort(function (a, b) { return C[b.id].at - C[a.id].at; });
    var h = '<div class="page"><div class="head"><h1>Mes recettes</h1>' + '<button class="btn main" data-a="add">' + ico('plus') + 'Ajouter</button></div>';
    live.forEach(function (r) {
      var c = C[r.id];
      h += '<button class="live" data-a="cook" data-id="' + r.id + '"><span class="small">En cours, ' + (c.i ? 'étape ' + c.i + ' sur ' + r.steps.length : 'mise en place') + '</span><h3 style="font-size:21px">' + esc(r.title) + '</h3>' + segs(r, c) + '</button>';
    });
    if (R.length > 4 || q) h += '<input type="search" id="q" placeholder="Titre ou ingrédient" aria-label="Chercher dans mes recettes" value="' + esc(q) + '">';
    return h + '<div class="list" id="res">' + cards() + '</div></div>';
  };
  function cards() {
    var w = P.norm(q).split(/\s+/).filter(Boolean);
    var l = R.filter(function (r) { var s = P.norm(r.title + ' ' + r.ings.join(' ') + ' ' + (r.cat || '')); return w.every(function (x) { return s.indexOf(x) >= 0; }); }).sort(function (a, b) { return b.added - a.added; });
    if (!l.length) return '<div class="empty soft">' + (q ? 'Aucune de tes recettes ne contient « ' + esc(q) + ' ».' : 'Pas encore de recette. Touche « Ajouter » pour importer la première.') + '</div>';
    return l.map(function (r) {
      return '<button class="card" data-a="open" data-id="' + r.id + '"><span class="pic">' + pic(r) + '</span><span class="txt"><h3>' + esc(r.title) + '</h3><span class="soft small">' + [dur(r.total), r.src].filter(Boolean).map(esc).join(' · ') + '</span></span></button>';
    }).join('');
  }
  function segs(r, c) {
    return '<div class="segs">' + r.steps.map(function (s, i) { return '<span class="seg' + (c.done[i] ? ' done' : '') + (c.i === i + 1 ? ' now' : '') + '"></span>'; }).join('') + '</div>';
  }

  var SITES = [
    ['Marmiton', 'https://www.marmiton.org/recettes/recherche.aspx?aqt=', 'marmiton.org/recettes'],
    ['Cuisine AZ', 'https://www.cuisineaz.com/recettes/recherche_terme.aspx?recherche=', 'cuisineaz.com/recettes'],
    ['750g', 'https://www.750g.com/recherche/?q=', '750g.com'],
    ['Journal des Femmes Cuisine', '', 'cuisine.journaldesfemmes.fr']
  ];
  function ddg(s) { return 'https://duckduckgo.com/?kl=fr-fr&q=' + encodeURIComponent('recette ' + term + ' ' + s); }
  function search(i) {
    term = ($('#term') ? $('#term').value : term).trim();
    if (!term) { toast('Écris d’abord ce que tu veux cuisiner'); if ($('#term')) $('#term').focus(); return; }
    if (i === 'all') { N.browse(ddg('(' + SITES.map(function (s) { return 'site:' + s[2].split('/')[0]; }).join(' OR ') + ')'), '', false); return; }
    var s = SITES[i], alt = ddg('site:' + s[2].split('/')[0]);
    N.browse(s[1] ? s[1] + encodeURIComponent(term) : alt, s[1] ? alt : '', false);
  }
  V.find = function () {
    return '<div class="page"><h1 style="margin-bottom:14px">Chercher une recette</h1><input type="search" id="term" enterkeyhint="search" placeholder="Tarte aux pommes, curry, quiche…" aria-label="Recette à chercher" value="' + esc(term) + '">' +
      '<h2>Sur quel site ?</h2><div class="stack"><button class="btn main wide" data-a="search" data-i="all">Les quatre à la fois</button>' +
      SITES.map(function (s, i) { return '<button class="site" data-a="search" data-i="' + i + '">' + s[0] + ico('go') + '</button>'; }).join('') + '</div>' +
      '<p class="soft" style="margin-top:18px">Ouvre une recette qui te plaît : le bouton jaune en bas de la page l’enregistre dans Mijote, lisible ensuite sans connexion.</p></div>';
  };
  V.shop = function () {
    var h = '<div class="page"><h1 style="margin-bottom:14px">Courses</h1><form class="flex" data-f="shop"><input type="text" id="item" placeholder="Ajouter un article" aria-label="Article"><button class="btn main" aria-label="Ajouter">' + ico('plus') + '</button></form><div style="margin-top:12px">';
    h += L.map(function (x, i) { return '<button class="row' + (x.ok ? ' on' : '') + '" data-a="shopck" data-i="' + i + '"><span class="check">' + ico('ok') + '</span><span class="grow"><span class="lab">' + esc(x.t) + '</span>' + (x.r ? '<br><span class="soft small">' + esc(x.r) + '</span>' : '') + '</span></button>'; }).join('');
    if (!L.length) h += '<p class="empty soft">Liste vide. Depuis une recette, « Ajouter aux courses » remplit la liste avec les bonnes quantités.</p>';
    else h += '<div class="two" style="margin-top:18px"><button class="btn" data-a="shopshare">Partager</button><button class="btn" data-a="shopclean">Retirer les cochés</button></div>';
    return h + '</div></div>';
  };
  V.set = function () {
    function opt(k, v, l) { return '<button class="btn' + (S[k] === v ? ' main' : '') + '" data-a="set" data-k="' + k + '" data-v=\'' + JSON.stringify(v) + '\'>' + l + '</button>'; }
    return '<div class="page"><h1>Réglages</h1><h2>Thème</h2><div class="flex">' + opt('theme', 'auto', 'Auto') + opt('theme', 'light', 'Clair') + opt('theme', 'dark', 'Sombre') + '</div>' +
      '<h2>Taille du texte en cuisine</h2><div class="flex">' + opt('zoom', 0.85, 'Petit') + opt('zoom', 1, 'Normal') + opt('zoom', 1.3, 'Grand') + '</div>' +
      '<h2>Lecture à voix haute</h2><div class="flex">' + opt('voice', false, 'À la demande') + opt('voice', true, 'À chaque étape') + '</div>' +
      '<h2>Sauvegarde</h2><div class="stack"><button class="btn wide" data-a="export">Enregistrer mes recettes dans un fichier</button><button class="btn wide" data-a="file">Restaurer ou importer un fichier</button></div><p class="soft small">La sauvegarde contient les recettes et les notes, sans les photos ; celles des sites sont retéléchargées.</p>' +
      '<p class="soft small" style="margin-top:28px">Mijote 1.1. Aucun compte, aucune pub, aucune statistique : tout reste sur ce téléphone. Police Bricolage Grotesque, licence OFL. Lecture des PDF par pdf.js (Mozilla), licence Apache 2.0.</p></div>';
  };

  V.recipe = function (s) {
    var r = get(s.id); if (!r) return V.home();
    var f = factor(r), c = C[r.id], n = (c && c.n) || r.want || r.servings;
    return '<div class="bar">' + ib('back', 'back', 'Retour') + '<h3></h3>' + ib('edit', 'edit', 'Modifier') + '</div>' + (r.pic ? '<div class="hero">' + pic(r) + '</div>' : '') +
      '<div class="page"><h1>' + esc(r.title) + '</h1><div class="facts">' + (r.prep ? '<span>Préparation <b>' + dur(r.prep) + '</b></span>' : '') + (r.cook ? '<span>Cuisson <b>' + dur(r.cook) + '</b></span>' : '') + (r.total ? '<span>Total <b>' + dur(r.total) + '</b></span>' : '') + (r.made ? '<span>Cuisinée <b>' + r.made + ' fois</b></span>' : '') + '</div>' +
      '<button class="btn fire wide" style="min-height:60px;font-size:18px" data-a="cook"' + (r.steps.length ? '' : ' disabled') + '>' + (c ? 'Reprendre ' + (c.i ? 'à l’étape ' + c.i : 'la mise en place') : 'Cuisiner pas à pas') + '</button>' +
      '<h2>Ingrédients</h2>' + portion(n) + r.ings.map(function (g) { return '<div class="row">' + esc(P.scale(g, f)) + '</div>'; }).join('') +
      (r.ings.length ? '<button class="btn wide" style="margin-top:12px" data-a="toshop">Ajouter aux courses</button>' : '') +
      '<h2>Étapes</h2>' + r.steps.map(function (x, i) { return (x.s && (!i || r.steps[i - 1].s !== x.s) ? '<h3 style="margin:16px 0 4px">' + esc(x.s) + '</h3>' : '') + '<div class="row"><span class="stepnum">' + (i + 1) + '</span><span class="grow">' + mark(x.t) + '</span></div>'; }).join('') +
      (r.note ? '<h2>Mes notes</h2><div class="note">' + esc(r.note) + '</div>' : '') +
      '<div class="stack" style="margin-top:26px">' + (/^https?:/.test(r.url) ? '<button class="btn wide" data-a="src">Voir la page d’origine' + (r.src ? ' (' + esc(r.src) + ')' : '') + '</button>' : '') + '<button class="btn wide" data-a="sharer">Partager la recette</button><button class="btn wide bad" data-a="del">Supprimer</button></div></div>';
  };
  function portion(n) { return '<div class="portion">' + ib('por', 'minus', 'Moins de portions', ' data-d="-1"') + '<span class="grow">Pour ' + n + (n > 1 ? ' portions' : ' portion') + '</span>' + ib('por', 'plus', 'Plus de portions', ' data-d="1"') + '</div>'; }
  function mark(t) {
    var o = '', p = 0;
    P.findTimes(t).forEach(function (m) { o += esc(t.slice(p, m.b)) + '<span class="t">' + esc(m.raw) + '</span>'; p = m.e; });
    return o + esc(t.slice(p));
  }

  /* ---------- Pas à pas ---------- */
  V.cook = function (s) {
    var r = get(s.id), c = C[r.id], f = factor(r), n = r.steps.length, i = c.i, h;
    h = '<div class="cook"><div class="bar">' + ib('back', 'x', 'Quitter, la progression est gardée') + '<h3>' + esc(r.title) + '</h3>' + ib('free', 'time', 'Minuteur libre') + ib('over', 'list', 'Toutes les étapes') + '</div>' +
      '<button class="segbtn" data-a="over" aria-label="Voir toutes les étapes">' + segs(r, c) + '</button><div class="body" style="--z:' + S.zoom + '">';
    if (i === 0) {
      h += '<div class="where"><span>Mise en place</span></div><h1 style="margin-bottom:14px">Sors tes ingrédients</h1>' + portion(c.n) + r.ings.map(function (g, k) { return '<button class="row' + (c.ing[k] ? ' on' : '') + '" data-a="ingck" data-i="' + k + '"><span class="check">' + ico('ok') + '</span><span class="lab">' + esc(P.scale(g, f)) + '</span></button>'; }).join('');
    } else if (i > n) {
      h += '<div class="where"><span>Terminé</span></div><h1>Bon appétit !</h1><p class="soft">Démarrée il y a ' + (dur(Math.max(60, Math.round((Date.now() - c.from) / 60000) * 60))) + '.</p><label for="note">Une note pour la prochaine fois</label><textarea id="note" placeholder="Moins de sucre, 5 min de four en plus…">' + esc(r.note) + '</textarea>';
    } else {
      var x = r.steps[i - 1], T = P.findTimes(x.t), run = timers.filter(function (t) { return t.rid === r.id && t.step === i; });
      h += '<div class="where"><span>Étape ' + i + ' sur ' + n + (x.s ? ', ' + esc(x.s) : '') + '</span>' + ib('say', 'say', 'Lire l’étape à voix haute') + '</div><p class="say">' + mark(x.t) + '</p>';
      run.forEach(function (t) { h += clock(t); });
      T.forEach(function (m) {
        var name = P.timerName(x.t, m.b), lab = name + ' ' + dur(m.sec);
        if (run.some(function (t) { return t.label.indexOf(lab) === 0; })) return;
        h += '<button class="start" data-a="start" data-s="' + m.sec + '" data-l="' + esc(lab) + '">' + ico('time') + '<span class="grow"><span class="big">' + dur(m.sec) + '</span><br><span>' + name + (m.max ? ', jusqu’à ' + dur(m.max) : '') + '</span></span><b>Lancer</b></button>';
      });
      var g = P.ingsInStep(r.ings, x.t);
      if (g.length) h += '<h2>Pour cette étape</h2><div class="need">' + g.map(function (k) { return '<div class="row">' + esc(P.scale(r.ings[k], f)) + '</div>'; }).join('') + '</div>';
    }
    h += '</div><div class="foot">' + (i ? '<button class="btn" data-a="prev" aria-label="Étape précédente">' + ico('back') + '</button>' : '') +
      '<button class="btn main grow" data-a="' + (i > n ? 'finish' : 'next') + '">' + (i === 0 ? 'Commencer' : i > n ? 'Terminer la recette' : i === n ? 'C’est fait, terminer' : 'C’est fait, étape suivante') + '</button></div></div>';
    return h;
  };
  function clock(t) {
    var p = t.state === 'pause';
    return '<div class="clock' + (p ? ' pause' : '') + '"><b>' + esc(t.label) + '</b><div class="big" data-t="' + t.id + '">' + digits(left(t)) + '</div><div class="flex"><button class="btn" data-a="tm" data-w="' + (p ? 'resume' : 'pause') + '" data-id="' + t.id + '">' + (p ? 'Reprendre' : 'Pause') + '</button><button class="btn" data-a="tm" data-w="plus" data-id="' + t.id + '">+1 min</button><button class="btn" data-a="tm" data-w="stop" data-id="' + t.id + '">Annuler</button></div></div>';
  }
  function sess(r) {
    if (!C[r.id]) C[r.id] = { i: 0, done: {}, ing: {}, n: r.want || r.servings, from: Date.now(), at: Date.now() };
    return C[r.id];
  }
  function move(r, i) {
    var c = sess(r); c.i = Math.max(0, Math.min(r.steps.length + 1, i)); c.at = Date.now(); saveC(); N.hush(); render(true);
    if (S.voice && c.i > 0 && c.i <= r.steps.length) N.speak(r.steps[c.i - 1].t);
  }
  function openCook(id, step) {
    var r = get(id); if (!r) return;
    sheet(''); var c = sess(r); if (step) c.i = Math.min(step, r.steps.length); saveC();
    if (top().v === 'cook' && top().id === id) return render(true);
    stack = [{ v: 'home' }, { v: 'recipe', id: id }, { v: 'cook', id: id }]; render(true);
  }
  function over(r) {
    var c = sess(r);
    sheet('<div class="sheet"><h2>Où j’en suis</h2><button class="ov' + (c.i === 0 ? ' now' : '') + '" data-a="jump" data-i="0"><span class="stepnum">0</span><span class="grow">Mise en place</span></button>' + r.steps.map(function (x, k) {
      var t = timers.filter(function (t) { return t.rid === r.id && t.step === k + 1; })[0];
      return '<button class="ov' + (c.i === k + 1 ? ' now' : c.done[k] ? ' done' : '') + '" data-a="jump" data-i="' + (k + 1) + '"><span class="stepnum">' + (c.done[k] && c.i !== k + 1 ? ico('ok') : k + 1) + '</span><span class="grow">' + esc(x.t) + (t ? '<br><span class="t" data-t="' + t.id + '">' + digits(left(t)) + '</span>' : '') + '</span></button>';
    }).join('') + '<button class="btn wide bad" style="margin-top:14px" data-a="reset">Abandonner et repartir de zéro</button></div>');
  }

  /* ---------- Édition ---------- */
  V.edit = function () {
    var d = draft;
    function m(s) { return s ? Math.round(s / 60) : ''; }
    return '<div class="bar">' + ib('back', 'x', 'Annuler') + '<h3>' + (get(d.id) ? 'Modifier' : 'Nouvelle recette') + '</h3><button class="btn main" data-a="save">Enregistrer</button></div><div class="page"><label for="e-title">Titre</label><input type="text" id="e-title" value="' + esc(d.title) + '">' +
      '<div class="two"><div><label for="e-n">Portions</label><input type="number" inputmode="numeric" min="1" id="e-n" value="' + d.servings + '"></div><div><label for="e-cat">Catégorie</label><input type="text" id="e-cat" value="' + esc(d.cat) + '"></div><div><label for="e-p">Préparation (min)</label><input type="number" inputmode="numeric" min="0" id="e-p" value="' + m(d.prep) + '"></div><div><label for="e-c">Cuisson (min)</label><input type="number" inputmode="numeric" min="0" id="e-c" value="' + m(d.cook) + '"></div></div>' +
      '<label for="e-i">Ingrédients, un par ligne</label><textarea id="e-i" rows="8">' + esc(d.ings.join('\n')) + '</textarea><label for="e-s">Étapes, une par ligne</label><p class="soft small" style="margin-top:0">Écris les durées dans le texte (« cuire 20 min ») : le minuteur apparaît tout seul. Une ligne qui commence par # crée une partie.</p><textarea id="e-s" rows="12">' + esc(stepsText(d.steps)) + '</textarea>' +
      '<label for="e-note">Mes notes</label><textarea id="e-note">' + esc(d.note) + '</textarea>' + (get(d.id) ? '<button class="btn wide" style="margin-top:14px" data-a="photo">Choisir une photo</button>' : '') + '</div>';
  };
  function stepsText(s) { return s.map(function (x, i) { return (x.s !== (i ? s[i - 1].s : '') && x.s ? '# ' + x.s + '\n' : '') + x.t.replace(/\n/g, ' '); }).join('\n'); }
  function readForm() {
    var g = function (k) { return $('#e-' + k).value.trim(); }, sec = '', st = [];
    var li = function (t) { return t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); };
    li(g('s')).forEach(function (l) { if (l[0] === '#') sec = l.replace(/^#+\s*/, ''); else st.push({ t: l, s: sec }); });
    var p = Math.max(0, +g('p') || 0) * 60, c = Math.max(0, +g('c') || 0) * 60;
    return { title: g('title'), servings: Math.max(1, Math.round(+g('n')) || 4), cat: g('cat'), prep: p, cook: c, total: p === Math.round(draft.prep / 60) * 60 && c === Math.round(draft.cook / 60) * 60 ? draft.total : p + c, ings: li(g('i')), steps: st, note: $('#e-note').value.trim() };
  }
  function dirty() { var f = readForm(); return f.title !== draft.title || f.ings.join('\n') !== draft.ings.join('\n') || stepsText(f.steps) !== stepsText(draft.steps) || f.note !== (draft.note || '').trim() || f.servings !== draft.servings || !get(draft.id) && !!f.title; }
  function askLeave() { sheet('<div class="sheet"><h2>Quitter sans enregistrer ?</h2><div class="stack"><button class="btn main wide" data-a="save">Enregistrer</button><button class="btn wide bad" data-a="leave">Abandonner les changements</button></div></div>'); }
  function edit(d) { draft = Object.assign({ id: uid(), title: '', img: '', servings: 4, prep: 0, cook: 0, total: 0, cat: '', ings: [], steps: [], note: '', url: '', src: '' }, d); go('edit'); }

  /* ---------- Import ---------- */
  function addRecipe(r) {
    var o = { id: uid(), title: String(r.title || 'Recette sans titre'), img: typeof r.img === 'string' ? r.img : '', servings: +r.servings > 0 ? +r.servings : 4, prep: +r.prep || 0, cook: +r.cook || 0, total: +r.total || 0, cat: String(r.cat || ''), url: String(r.url || ''), src: String(r.src || ''), note: String(r.note || ''), made: +r.made || 0, added: Date.now(),
      ings: (r.ings || []).map(String), steps: (r.steps || []).filter(function (s) { return s && s.t; }).map(function (s) { return { t: String(s.t), s: String(s.s || '') }; }) };
    R.push(o); if (/^https?:/.test(o.img)) N.fetchImage(o.id, o.img);
    return o;
  }
  function same(r) { return R.filter(function (x) { return r.url ? x.url === r.url : x.title === r.title && x.ings.join() === (r.ings || []).join(); })[0]; }
  function show(id) { stack = [{ v: 'home' }, { v: 'recipe', id: id }]; render(true); }
  function importText(t) {
    var r = P.fromText(t);
    if (!r.ings.length && !r.steps.length) { toast('Je n’ai pas reconnu de recette dans ce texte'); return; }
    stack = [{ v: 'home' }]; edit(r); toast('Vérifie puis enregistre');
  }
  function openUrl(u) { N.browse(u, '', true); }
  function addSheet() {
    sheet('<div class="sheet"><h2>Ajouter une recette</h2><div class="stack"><button class="site" data-a="tofind">La chercher sur les sites' + ico('go') + '</button><button class="site" data-a="link">Coller un lien' + ico('go') + '</button><button class="site" data-a="paste">Coller un texte' + ico('go') + '</button><button class="site" data-a="file">Ouvrir un fichier (PDF, Word, texte, HTML, JSON)' + ico('go') + '</button><button class="site" data-a="new">L’écrire moi-même' + ico('go') + '</button></div></div>');
  }
  function on(type, d) {
    if (type === 'timers') { timers = d; tick(true); }
    else if (type === 'web') {
      var r = P.fromLd(d.recipe, d.url), e = same(r);
      if (e) { show(e.id); toast('Déjà dans tes recettes'); return; }
      e = addRecipe(r); saveR(); show(e.id); toast('Recette importée');
    } else if (type === 'shared') { var m = /https?:\/\/\S+/.exec(d); if (m && d.length < 600) openUrl(m[0]); else importText(d); }
    else if (type === 'goto') openCook(d.rid, d.step);
    else if (type === 'image') { var x = get(d.id); if (x) { x.pic = 1; imgV[d.id] = d.v; saveR(); if (top().v === 'home' || top().v === 'recipe') render(); } }
    else if (type === 'files') {
      if (d.some(function (f) { return f.pdf; })) sheet('<div class="sheet"><h2>Lecture du PDF…</h2><p class="soft">Quelques secondes selon le nombre de pages.</p></div>');
      Promise.all(d.map(function (f) {
        if (f.error) return { err: f.name + ' : ' + f.error };
        return Promise.resolve(f.pdf ? readPdf(f.pdf) : P.fromFile(f.name, f.text).recipes).then(function (l) {
          return l.length ? { l: l } : { err: f.name + ' : aucune recette reconnue' };
        }, function (e) { return { err: f.name + ' : ' + e.message }; });
      })).then(function (res) {
        var n = 0, dup = 0, err = '', last;
        sheet('');
        // Un PDF n'a pas de structure : on fait relire avant d'enregistrer
        if (d.length === 1 && d[0].pdf && res[0].l && res[0].l.length === 1) {
          if ((last = same(res[0].l[0]))) { show(last.id); toast('Déjà dans tes recettes'); return; }
          stack = [{ v: 'home' }]; edit(res[0].l[0]); toast('Vérifie puis enregistre'); return;
        }
        res.forEach(function (x) {
          if (x.err) err = x.err;
          (x.l || []).forEach(function (r) { if (same(r)) { dup++; return; } last = addRecipe(r); n++; });
        });
        if (n) saveR();
        if (n === 1) show(last.id); else tab('home');
        toast([n ? n + (n > 1 ? ' recettes importées' : ' recette importée') : '', dup ? dup + ' déjà présente' + (dup > 1 ? 's' : '') : '', err].filter(Boolean).join(', '), err ? 6000 : 0);
      });
    }
  }
  var lib;
  function readPdf(key) { // lecteur chargé seulement au premier PDF
    lib = lib || new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'pdfjs.js';
      s.onload = function () { if (!window.pdfjsLib) { s.onerror(); return; } window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs.worker.js'; ok(window.pdfjsLib); };
      s.onerror = function () { lib = null; no(new Error('le lecteur PDF demande un « Android System WebView » plus récent')); };
      document.head.appendChild(s);
    });
    return Promise.all([lib, fetch('pdf/' + key).then(function (r) { if (!r.ok) throw new Error('fichier perdu, réessaie'); return r.arrayBuffer(); })]).then(function (x) { return window.PdfText.read(x[0], new Uint8Array(x[1])); });
  }

  /* ---------- Actions ---------- */
  var A = {
    back: function () { back(); }, tab: function (d) { tab(d.v); }, add: addSheet,
    open: function (d) { go('recipe', { id: d.id }); },
    cook: function (d) { openCook(d.id || top().id); },
    search: function (d) { search(d.i); }, tofind: function () { sheet(''); tab('find'); },
    link: function () { sheet('<form class="sheet" data-f="link"><h2>Coller un lien</h2><input type="url" id="url" placeholder="https://…" aria-label="Lien de la recette"><button class="btn main wide" style="margin-top:12px">Ouvrir et importer</button></form>'); $('#url').focus(); },
    paste: function () { sheet('<form class="sheet" data-f="paste"><h2>Coller un texte</h2><textarea id="txt" rows="9" placeholder="Titre, ingrédients, préparation…" aria-label="Texte de la recette"></textarea><button class="btn main wide" style="margin-top:12px">Importer</button></form>'); $('#txt').focus(); },
    file: function () { sheet(''); N.pickFile(); }, 'new': function () { sheet(''); edit({}); },
    edit: function () { edit(get(top().id)); }, photo: function () { N.pickPhoto(draft.id); },
    leave: function () { sheet(''); stack.pop(); render(true); },
    save: function () {
      var f = readForm(), e = get(draft.id); sheet('');
      if (!f.title) { toast('Donne un titre à la recette'); $('#e-title').focus(); return; }
      if (e) { if (C[e.id] && stepsText(e.steps) !== stepsText(f.steps)) { C[e.id].i = Math.min(C[e.id].i, f.steps.length); saveC(); } Object.assign(e, f); if (C[e.id]) saveC(); }
      else { e = addRecipe(Object.assign({}, draft, f)); }
      saveR(); show(e.id); toast('Enregistré');
    },
    por: function (d) {
      var r = get(top().id), c = C[r.id], n = Math.max(1, Math.min(99, ((c && c.n) || r.want || r.servings) + +d.d));
      r.want = n; if (c) { c.n = n; saveC(); } saveR(); render();
    },
    toshop: function () {
      var r = get(top().id), f = factor(r), ing = r.ings.map(function (g) { return { t: P.scale(g, f), r: r.title, ok: false }; });
      L = L.filter(function (x) { return x.r !== r.title; }).concat(ing); saveL(); toast(ing.length + ' ingrédients dans tes courses');
    },
    shopck: function (d) { L[+d.i].ok = !L[+d.i].ok; saveL(); render(); },
    shopclean: function () { L = L.filter(function (x) { return !x.ok; }); saveL(); render(); },
    shopshare: function () { N.share(L.filter(function (x) { return !x.ok; }).map(function (x) { return '- ' + x.t; }).join('\n')); },
    src: function () { N.browse(get(top().id).url, '', false); },
    sharer: function () { var r = get(top().id), f = factor(r); N.share(r.title + '\n\nIngrédients (pour ' + Math.round(r.servings * f) + ')\n' + r.ings.map(function (g) { return '- ' + P.scale(g, f); }).join('\n') + '\n\nPréparation\n' + r.steps.map(function (s, i) { return (i + 1) + '. ' + s.t; }).join('\n') + (r.url ? '\n\n' + r.url : '')); },
    del: function () { sheet('<div class="sheet"><h2>Supprimer « ' + esc(get(top().id).title) + ' » ?</h2><p class="soft">Tes notes et ses minuteurs partent avec.</p><div class="two"><button class="btn" data-a="shut">Garder</button><button class="btn bad" data-a="delok">Supprimer</button></div></div>'); },
    delok: function () { var id = top().id; stopAll(id); N.deleteImage(id); R = R.filter(function (r) { return r.id !== id; }); delete C[id]; saveR(); saveC(); sheet(''); tab('home'); },
    shut: function () { sheet(''); },
    set: function (d) { S[d.k] = JSON.parse(d.v); saveS(); theme(); render(); },
    'export': function () { N.export('mijote-recettes.json', JSON.stringify({ app: 'mijote', v: 1, recipes: R }, null, 1)); },
    ingck: function (d) { var r = get(top().id), c = C[r.id]; c.ing[d.i] = !c.ing[d.i]; saveC(); render(); },
    next: function () { var r = get(top().id), c = C[r.id]; if (c.i > 0) c.done[c.i - 1] = 1; move(r, c.i + 1); },
    prev: function () { var r = get(top().id); move(r, C[r.id].i - 1); },
    finish: function () { var r = get(top().id); r.note = $('#note').value.trim(); r.made = (r.made || 0) + 1; delete C[r.id]; saveR(); saveC(); stopAll(r.id); tab('home'); toast('Recette terminée'); },
    over: function () { over(get(top().id)); },
    jump: function (d) { sheet(''); move(get(top().id), +d.i); },
    reset: function () { var id = top().id; stopAll(id); delete C[id]; saveC(); sheet(''); stack.pop(); render(true); },
    say: function () { var r = get(top().id); N.speak(r.steps[C[r.id].i - 1].t); },
    start: function (d) { var r = get(top().id); N.startTimer(d.l, r.id, C[r.id].i, +d.s); },
    free: function () { sheet('<form class="sheet" data-f="free"><h2>Minuteur libre</h2><div class="flex" style="flex-wrap:wrap">' + [1, 3, 5, 10, 15, 30].map(function (m) { return '<button type="button" class="btn" data-a="quick" data-m="' + m + '">' + m + ' min</button>'; }).join('') + '</div><label for="fm">Autre durée, en minutes</label><div class="flex"><input type="number" inputmode="decimal" step="any" min="0" id="fm"><button class="btn fire">Lancer</button></div></form>'); },
    quick: function (d) { free(+d.m); },
    tm: function (d) { N.timer(d.w, +d.id); },
    chip: function (d) { var t = timers.filter(function (x) { return x.id === +d.id; })[0]; if (t) openCook(t.rid, t.step); },
    ringstop: function (d) { ringing = null; sheet(''); N.timer('stop', +d.id); }, ringplus: function (d) { ringing = null; sheet(''); N.timer('plus', +d.id); }
  };
  function free(m) { if (!(m > 0)) { toast('Indique une durée'); return; } var r = get(top().id); sheet(''); N.startTimer('Minuteur ' + dur(Math.round(m * 60)), r.id, C[r.id].i, Math.round(m * 60)); }
  function stopAll(id) { timers.filter(function (t) { return t.rid === id; }).forEach(function (t) { N.timer('stop', t.id); }); }

  document.addEventListener('click', function (e) {
    if (e.target.id === 'layer' && !ringing) { sheet(''); return; }
    var b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) A[b.dataset.a](b.dataset);
  });
  document.addEventListener('submit', function (e) {
    e.preventDefault(); var k = e.target.dataset.f;
    if (k === 'shop') { var v = $('#item').value.trim(); if (v) { L.unshift({ t: v, ok: false }); saveL(); render(); $('#item').focus(); } }
    else if (k === 'link') { var u = $('#url').value.trim(); if (!/^https?:\/\//i.test(u)) u = 'https://' + u; if (!/^https?:\/\/[^\s.]+\.\S+$/i.test(u)) { toast('Ce lien n’est pas valide'); return; } sheet(''); openUrl(u); }
    else if (k === 'paste') { var t = $('#txt').value; sheet(''); importText(t); }
    else if (k === 'free') free(parseFloat($('#fm').value.replace(',', '.')));
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'q') { q = e.target.value; $('#res').innerHTML = cards(); } if (e.target.id === 'term') term = e.target.value; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'term') search('all'); });
  document.addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

  /* ---------- Affichage ---------- */
  function theme() { var d = S.theme === 'dark' || S.theme === 'auto' && N.systemDark(); document.documentElement.dataset.theme = d ? 'dark' : 'light'; N.theme(d); }
  function render(scroll) {
    var s = top(), v = $('#view'), b = v.querySelector('.body'), y = v.scrollTop, y2 = b ? b.scrollTop : 0;
    if ((s.v === 'recipe' || s.v === 'cook') && !get(s.id)) { stack = [s = { v: 'home' }]; }
    v.innerHTML = V[s.v](s);
    v.scrollTop = scroll ? 0 : y; b = v.querySelector('.body'); if (b) b.scrollTop = scroll ? 0 : y2;
    $('#tabs').innerHTML = stack.length > 1 ? '' : [['home', 'book', 'Recettes'], ['find', 'find', 'Chercher'], ['shop', 'cart', 'Courses'], ['set', 'gear', 'Réglages']].map(function (t) { return '<button data-a="tab" data-v="' + t[0] + '"' + (t[0] === s.v ? ' aria-current="page"' : '') + '>' + ico(t[1]) + t[2] + '</button>'; }).join('');
    N.keepOn(s.v === 'cook'); chips();
  }
  function chips() {
    var s = top(), c = s.v === 'cook' && C[s.id];
    $('#timers').innerHTML = timers.filter(function (t) { return t.state !== 'ring' && !(c && t.rid === s.id && t.step === c.i); }).sort(function (a, b) { return left(a) - left(b); }).map(function (t) {
      return '<button class="chip ' + t.state + '" data-a="chip" data-id="' + t.id + '"><b data-t="' + t.id + '">' + digits(left(t)) + '</b><span>' + esc(t.label) + '</span></button>';
    }).join('');
  }
  function tick(changed) {
    if (changed) {
      if (top().v === 'cook') { var k = $('#note') || document.activeElement && document.activeElement.id === 'fm'; if (!k) render(); else chips(); } else chips();
      var g = timers.filter(function (t) { return t.state === 'ring'; })[0];
      if (g && ringing !== g.id) {
        ringing = g.id; var r = get(g.rid);
        sheet('<div class="sheet ring">' + '<b>C’est prêt</b><h2>' + esc(g.label) + '</h2>' + (r ? '<p>' + esc(r.title) + ', étape ' + g.step + '</p>' : '') + '<div class="two"><button class="btn alt" data-a="ringplus" data-id="' + g.id + '">+1 min</button><button class="btn main" data-a="ringstop" data-id="' + g.id + '">Arrêter</button></div></div>');
      } else if (!g && ringing) { ringing = null; sheet(''); }
    }
    timers.forEach(function (t) { if (t.state === 'run') document.querySelectorAll('[data-t="' + t.id + '"]').forEach(function (e) { e.textContent = digits(left(t)); }); });
  }

  theme(); try { timers = JSON.parse(N.timers()); } catch (e) { timers = []; }
  render(true); tick(true); setInterval(tick, 250);
  N.ready();
  return { on: on, back: back };
})();
