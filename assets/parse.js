/* Mijote — analyse des recettes (aucune dépendance, testable avec Node) */
(function (root) {
  'use strict';

  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', iuml: 'ï', ucirc: 'û', ugrave: 'ù', oelig: 'œ', Eacute: 'É', Agrave: 'À', deg: '°', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', frac12: '½', frac14: '¼', frac34: '¾' };

  function decode(s) {
    return s.replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, function (m, e) {
      if (e[0] === '#') {
        var n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
      }
      return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m;
    });
  }

  // HTML -> texte, en gardant les retours à la ligne
  function clean(s) {
    if (s === null || s === undefined) return '';
    s = String(s).replace(/<\s*(br|\/p|\/li|\/div|\/h\d)\b[^>]*>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '');
    s = decode(decode(s));
    return s.replace(/[ \t\u00a0\u202f]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
  }

  function line(s) { return clean(s).replace(/\s+/g, ' '); }

  function isoDur(s) {
    var m = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(String(s || '').trim());
    if (!m) return 0;
    return Math.round((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0));
  }

  function arr(x) { return x === null || x === undefined ? [] : Array.isArray(x) ? x : [x]; }

  function splitText(t) {
    t = clean(t);
    var parts = t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    if (parts.length === 1) {
      var num = t.split(/(?:^|\s)(?:étape\s*)?\d{1,2}\s*[.)]\s+(?=[A-ZÀ-Ý])/i).map(function (x) { return x.trim(); }).filter(Boolean);
      if (num.length > 1) parts = num;
    }
    if (parts.length === 1 && t.length > 260) {
      // un seul pavé : on regroupe les phrases par blocs courts
      var ph = t.match(/[^.!?]+(?:[.!?]+(?=\s+[A-ZÀ-Ý]|$)|[.!?](?!\s)|$)/g) || [t], out = [], cur = '';
      var buf = '';
      ph.forEach(function (p) {
        buf += p;
        if (/[.!?]\s*$/.test(p)) {
          if (cur && (cur + buf).length > 200) { out.push(cur.trim()); cur = ''; }
          cur += buf; buf = '';
        }
      });
      cur += buf;
      if (cur.trim()) out.push(cur.trim());
      parts = out;
    }
    return parts.map(function (p) {
      return p.replace(/^(?:étape\s*\d+\s*[:.)-]*|\d{1,2}\s*[.)]\s+|[-•*–·▪■□○●◦➢✓✔❑☐]\s+)/i, '').trim();
    }).filter(function (p) { return p && !/^étape\s*\d*$/i.test(p); });
  }

  function steps(ins) {
    var out = [];
    (function walk(x, sec) {
      arr(x).forEach(function (n) {
        if (typeof n === 'string') { splitText(n).forEach(function (t) { out.push({ t: t, s: sec }); }); return; }
        if (!n || typeof n !== 'object') return;
        if (n.itemListElement) {
          var isSec = /HowToSection/i.test(String(n['@type']));
          walk(n.itemListElement, isSec ? line(n.name) : sec);
          return;
        }
        if (n.item) { walk(n.item, sec); return; }
        var t = clean(n.text || n.description || n.name || '').replace(/\n/g, ' ');
        t = t.replace(/^(?:étape\s*\d+\s*[:.)-]*|\d{1,2}\s*[.)]\s+)/i, '').trim();
        if (t) out.push({ t: t, s: sec });
      });
    })(ins, '');
    return out;
  }

  function imgUrl(i) {
    i = arr(i)[0];
    if (i && typeof i === 'object') i = arr(i.url || i.contentUrl)[0];
    i = typeof i === 'string' ? i.trim() : '';
    if (i.indexOf('//') === 0) i = 'https:' + i;
    return /^https?:\/\//.test(i) ? i : '';
  }

  function servings(y) {
    var v = arr(y).map(function (z) { return typeof z === 'object' && z ? z.value : z; });
    for (var i = 0; i < v.length; i++) {
      var m = /\d+/.exec(String(v[i]));
      if (m && +m[0] > 0) return +m[0];
    }
    return 4;
  }

  function isRecipe(n) { return n && typeof n === 'object' && arr(n['@type']).some(function (t) { return /(^|\/)Recipe$/i.test(String(t)); }); }

  function findRecipes(data) {
    var out = [];
    (function walk(n, d) {
      if (!n || typeof n !== 'object' || d > 8) return;
      if (isRecipe(n)) { out.push(n); return; }
      (Array.isArray(n) ? n : Object.keys(n).map(function (k) { return n[k]; })).forEach(function (c) { walk(c, d + 1); });
    })(data, 0);
    return out;
  }

  function site(url) {
    var h = (/^https?:\/\/([^\/?#]+)/.exec(url || '') || [])[1] || '';
    h = h.replace(/^www\./, '');
    var N = { 'marmiton.org': 'Marmiton', 'cuisineaz.com': 'Cuisine AZ', '750g.com': '750g', 'cuisine.journaldesfemmes.fr': 'Journal des Femmes' };
    return N[h] || h;
  }

  function fromLd(n, url) {
    var prep = isoDur(n.prepTime), cook = isoDur(n.cookTime), total = isoDur(n.totalTime);
    return {
      title: line(n.name) || 'Recette sans titre',
      img: imgUrl(n.image || n.thumbnailUrl),
      servings: servings(n.recipeYield),
      prep: prep, cook: cook, total: total || prep + cook,
      ings: arr(n.recipeIngredient || n.ingredients).map(line).filter(Boolean),
      steps: steps(n.recipeInstructions),
      cat: line(arr(n.recipeCategory)[0]),
      url: url || (typeof n.url === 'string' ? n.url : ''),
      src: site(url || n.url), note: ''
    };
  }

  /* ---------- Durées dans une phrase ---------- */
  var W = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, dix: 10, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, 'quarante-cinq': 45, soixante: 60 };
  var NUM = '(\\d+(?:[.,]\\d+)?|quarante-cinq|soixante|quarante|trente|vingt|quinze|douze|dix|huit|sept|six|cinq|quatre|trois|deux|une|un)';
  var UNIT = '(heures?|h|minutes?|mins?|mn|secondes?|secs?|s)(?![\\wÀ-ÿ])';
  var B = '(?<![\\wÀ-ÿ.,/])';
  function num(s) { s = s.toLowerCase(); return W[s] || parseFloat(s.replace(',', '.')); }
  function mul(u) { return /^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1; }

  function findTimes(t) {
    var out = [];
    function add(m, a, b) {
      var s = m.index, e = s + m[0].length;
      if (!(a > 0) || a > 7 * 86400) return;
      if (out.some(function (o) { return s < o.e && e > o.b; })) return;
      out.push({ b: s, e: e, raw: m[0], sec: Math.round(a), max: b ? Math.round(b) : 0 });
    }
    function each(src, fn) { var r = new RegExp(src, 'gi'), m; while ((m = r.exec(t))) fn(m); }
    // fractions d'heure
    each(B + "(?:(trois|3)\\s+quarts?|3\\/4)\\s+d['’]heure", function (m) { add(m, 2700); });
    each(B + "(?:(?:une?\\s+)?quart|1\\/4)\\s+d['’]heure", function (m) { add(m, 900); });
    each(B + "(?:(?:une?\\s+)?demi[e]?[\\s-]heure|(?:1\\/2|½)\\s*(?:h|heure)(?![\\wÀ-ÿ]))", function (m) { add(m, 1800); });
    // fourchettes : 10 à 15 min, entre 2 et 3 heures
    each(B + '(entre\\s+)?' + NUM + '\\s*(?:' + UNIT + '\\s*)?(à|-|–|ou|et)\\s*' + NUM + '\\s*' + UNIT, function (m) {
      if (/^et$/i.test(m[4]) && !m[1]) return;
      var u = m[3] || m[6], a = num(m[2]) * mul(u), b = num(m[5]) * mul(m[6]);
      if (b > a) add(m, a, b);
    });
    // 1 h 30, 1 heure 30 minutes, une heure et demie
    each(B + NUM + '\\s*(?:heures?|h)(?:\\s*(?:et\\s+)?(\\d{1,2})\\s*(?:minutes?|mins?|mn)(?![\\wÀ-ÿ])|\\s?(\\d{2})(?!\\d|\\s*(?:kg|g|mg|cl|ml|dl|l|cm|°|%|pers|parts?|œufs?|oeufs?)(?![\\wÀ-ÿ]))|\\s+et\\s+(demie?|quart)(?![\\wÀ-ÿ]))', function (m) {
      add(m, num(m[1]) * 3600 + (m[4] ? (/^q/i.test(m[4]) ? 900 : 1800) : +(m[2] || m[3]) * 60));
    });
    // 1 min 30
    each(B + NUM + '\\s*(?:minutes?|mins?|mn)\\s*(?:et\\s+)?(\\d{1,2})\\s*(?:secondes?|secs?|s)(?![\\wÀ-ÿ])', function (m) { add(m, num(m[1]) * 60 + +m[2]); });
    each(B + NUM + '\\s*(?:minutes?|min)\\s+et\\s+demie?(?![\\wÀ-ÿ])', function (m) { add(m, num(m[1]) * 60 + 30); });
    each(B + NUM + '\\s*' + UNIT, function (m) { add(m, num(m[1]) * mul(m[2])); });
    return out.sort(function (a, b) { return a.b - b.b; });
  }

  // Nom court du minuteur d'après le verbe le plus proche avant la durée
  var VERBS = [[/repos|laisse[rz]? pos/, 'Repos'], [/lev[eé]|pouss/, 'Levée'], [/frigo|r[ée]frig|frais|refroid/, 'Au frais'], [/cong[eé]l/, 'Congélation'], [/infus/, 'Infusion'], [/marin/, 'Marinade'], [/tremp/, 'Trempage'], [/mijot/, 'Mijoter'], [/bouil|[eé]bullition/, 'Ébullition'], [/fri(?:re|te|ture)/, 'Friture'], [/gril/, 'Gril'], [/rissol|dor[eé]|saisi|revenir/, 'Dorer'], [/(?<!pr[ée])chauff/, 'Chauffer'], [/four|enfourn/, 'Four'], [/cui[rst]|cuisson/, 'Cuisson'], [/pr[ée]chauff/, 'Préchauffage'], [/m[ée]lang|remu|fouett|batt|p[ée]tri|mix/, 'Mélanger']];
  function timerName(text, b) {
    var s = text.slice(0, b).toLowerCase(), best = -1, name = '';
    VERBS.forEach(function (v) {
      var r = new RegExp(v[0].source, 'g'), m, last = -1;
      while ((m = r.exec(s))) last = m.index;
      if (last > best) { best = last; name = v[1]; }
    });
    if (!name) { s = text.slice(b).toLowerCase(); VERBS.some(function (v) { if (v[0].test(s)) { name = v[1]; return true; } return false; }); }
    return name || 'Minuteur';
  }

  /* ---------- Quantités ---------- */
  var FR = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
  function qty(s) {
    s = s.trim();
    var m = /^(\d+)?\s*([½¼¾⅓⅔])$/.exec(s);
    if (m) return (+m[1] || 0) + FR[m[2]];
    m = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(s);
    if (m) return (+m[1] || 0) + m[2] / m[3];
    return parseFloat(s.replace(',', '.'));
  }
  function fmtQty(n) {
    if (n >= 20) return String(Math.round(n));
    var i = Math.floor(n + 1e-9), f = n - i, best = null;
    [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '+']].forEach(function (p) {
      if (Math.abs(f - p[0]) < 0.035) best = p[1];
    });
    if (best === '+') return String(i + 1);
    if (best !== null && (i || best)) return (i ? i + (best ? ' ' : '') : '') + best;
    return String(Math.round(n * 10) / 10 || Math.round(n * 100) / 100).replace('.', ',');
  }
  var Q = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\s*[½¼¾⅓⅔]|\\d+(?:[.,]\\d+)?)';
  function scale(ing, f) {
    if (!f || Math.abs(f - 1) < 1e-6) return ing;
    var r = new RegExp('^((?:[^\\d½¼¾⅓⅔]*:\\s*)?)(' + Q + ')(?:(\\s*(?:à|-|–|ou)\\s*)(' + Q + '))?(?!\\s*%)');
    return ing.replace(r, function (m, pre, a, sep, b) {
      return pre + fmtQty(qty(a) * f) + (b ? sep + fmtQty(qty(b) * f) : '');
    });
  }

  function norm(s) { return s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var STOP = ' kg mg cl dl ml litre gramme cuillere cuilleree cuil soupe cafe cas cac verre tasse pincee sachet paquet boite pot brique tranche gousse feuille brin botte bouquet branche filet noisette morceau zeste rouleau gros grosse petit petite moyen moyenne grand grande bon bonne beau belle frais fraiche fraiches sec seche entier entiere demi quelque peu environ type bio doux douce tiede chaud chaude froid froide fin fine rape rapee hache hachee coupe coupee fondu fondue mou molle pour par avec sans des les une aux sur ou et de du la le en au facultatif selon gout poudre poids personne rouge blanc blanche vert verte noir noire jaune liquide epais epaisse nature qualite temperature ambiante preference votre plus moins choix deux trois quatre ';
  function sing(w) { return w.length > 3 ? w.replace(/(eaux)$/, 'eau').replace(/[sx]$/, '') : w; }
  function keywords(ing) {
    var s = norm(ing).replace(/\([^)]*\)/g, ' ').replace(/[^a-z]+/g, ' ').trim();
    return s.split(' ').map(sing).filter(function (w) { return w.length > 2 && STOP.indexOf(' ' + w + ' ') < 0; });
  }
  function ingsInStep(ings, text) {
    var words = {};
    norm(text).replace(/[^a-z]+/g, ' ').split(' ').forEach(function (w) { words[sing(w)] = 1; });
    var out = [];
    ings.forEach(function (g, i) { if (keywords(g).some(function (k) { return words[k]; })) out.push(i); });
    return out;
  }

  /* ---------- Texte libre ---------- */
  function fromText(txt) {
    var L = clean(txt.replace(/\r/g, '')).split('\n').map(function (x) { return x.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim(); }).filter(Boolean);
    var r = { title: '', img: '', servings: 4, prep: 0, cook: 0, total: 0, ings: [], steps: [], cat: '', url: '', src: '', note: '' };
    var mode = 'head', ste = [], sawIng = false;
    L.forEach(function (l) {
      var n = norm(l).replace(/[:\s]+$/, ''), m;
      if (/^(les )?ingredients?\b/.test(n) && n.length < 60) { mode = 'ing'; sawIng = true; if ((m = /(\d+)\s*(pers|part|port|cr)/.exec(n))) r.servings = +m[1]; return; }
      if (/^(la |les )?(preparation|instructions?|etapes?|recette|realisation|methode|deroule)( de (la )?(recette|preparation))?$/.test(n) && (sawIng || n !== 'recette')) { mode = 'step'; return; }
      if (/^(notes?|astuces?|conseils?)$/.test(n)) { mode = 'note'; return; }
      if ((m = /^(?:pour|portions?|parts?|nombre de personnes)\D{0,4}(\d+)/.exec(n)) && n.length < 40) { r.servings = +m[1]; return; }
      if ((m = /^(?:temps de (preparation|cuisson|repos)\s*:?|(preparation|cuisson|repos)\s*(?::|(?=\d)))\s*(.+)/.exec(n))) {
        m = [m[0], m[1] || m[2], m[3]];
        var many = n.match(/(preparation|cuisson|repos)\s*:?\s*\d[^a-z]*[a-z]+(?:\s*\d+\s*(?:min[a-z]*|mn))?/g) || [];
        if (many.length > 1) { many.forEach(function (x) { var y = findTimes(x)[0]; if (y) { if (/^cuisson/.test(x)) r.cook = y.sec; else r.prep += y.sec; } }); return; }
        var d = l.length < 60 && findTimes(m[2])[0];
        if (d) { if (m[1] === 'cuisson') r.cook = d.sec; else r.prep += d.sec; return; }
        if (m[1] === 'preparation') { mode = 'step'; ste.push(l.replace(/^[^:]*:\s*/, '')); return; }
      }
      if ((m = /https?:\/\/\S+/.exec(l)) && m[0].length === l.length) { r.url = l; r.src = site(l); return; }
      if (mode === 'head') {
        if (!r.title) { r.title = l.replace(/^(titre|recette)\s*:\s*/i, ''); return; }
        if (/^[-•*–]\s/.test(l) || /^(\d|½|¼|¾)/.test(l) && !/^\d+\s*[.)]\s/.test(l) && l.length < 70) { r.ings.push(l.replace(/^[-•*–·▪■□○●◦➢✓✔❑☐]\s*/, '')); return; }
        ste.push(l); return;
      }
      if (mode === 'ing') {
        if (/^\d{1,2}\s*[.)]\s+[A-ZÀ-Ý]/.test(l) || l.length > 110) { mode = 'step'; ste.push(l); return; }
        r.ings.push(l.replace(/^[-•*–·▪■□○●◦➢✓✔❑☐]\s*/, '')); return;
      }
      if (mode === 'note') { r.note += (r.note ? '\n' : '') + l; return; }
      ste.push(l);
    });
    r.title = r.title || 'Recette sans titre';
    r.steps = splitText(ste.join('\n')).map(function (t) { return { t: t, s: '' }; });
    r.total = r.prep + r.cook;
    return r;
  }

  // Fichier : JSON (sauvegarde Mijote, schema.org), HTML ou texte
  function fromFile(name, text) {
    var t = text.replace(/^\ufeff/, '').trim(), out = [], m;
    if (/^[\[{]/.test(t)) {
      var j; try { j = JSON.parse(t); } catch (e) { j = null; }
      if (j) {
        if (j.app === 'mijote' && Array.isArray(j.recipes)) return { recipes: j.recipes, backup: true };
        return { recipes: findRecipes(j).map(function (n) { return fromLd(n, typeof n.url === 'string' ? n.url : ''); }) };
      }
    }
    if (/<html|<script|<body/i.test(t)) {
      var re = /<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
      while ((m = re.exec(t))) { try { findRecipes(JSON.parse(m[1])).forEach(function (n) { out.push(fromLd(n, '')); }); } catch (e) { /* bloc illisible */ } }
      if (out.length) return { recipes: out };
      t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
    }
    var r = fromText(t);
    return { recipes: r.ings.length || r.steps.length ? [r] : [] };
  }

  var P = { clean: clean, isoDur: isoDur, findRecipes: findRecipes, fromLd: fromLd, findTimes: findTimes, timerName: timerName, scale: scale, ingsInStep: ingsInStep, fromText: fromText, fromFile: fromFile, norm: norm, site: site };
  if (typeof module !== 'undefined') module.exports = P; else root.Parse = P;
})(this);
