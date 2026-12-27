/* Mijote — remet dans l'ordre le texte d'un PDF (colonnes, lignes coupées), puis en tire les recettes */
(function (root) {
  'use strict';
  var P = typeof module !== 'undefined' ? require('./parse.js') : root.Parse;
  var BUL = /^\s*([-•*–·▪■□○●◦➢✓✔❑☐]|\d{1,2}\s*[.)-]\s)/;
  var SMALL = /^\s*(?:[-•*–·▪■□○●◦☐]|[\d\s.,\/½¼¾⅓⅔]+\s*(?:kg|g|mg|l|dl|cl|ml|cs|cc|c\.? ?à ?[sc]\.?|[.)])?|étape\s*\d+)\s*$/i;

  // Morceaux d'une page -> rangées de segments séparés par de vrais blancs
  function rows(items) {
    var it = items.filter(function (i) { return i.s.trim(); }).sort(function (a, b) { return a.y - b.y || a.x - b.x; }), R = [];
    it.forEach(function (i) {
      var r = R.filter(function (r) { return Math.abs(r.y - i.y) < Math.min(r.h, i.h) * 0.45; })[0];
      if (r) r.it.push(i); else R.push({ y: i.y, h: i.h, it: [i] });
    });
    return R.sort(function (a, b) { return a.y - b.y; }).map(function (r) {
      var seg = [];
      r.it.sort(function (a, b) { return a.x - b.x; }).forEach(function (i) {
        var l = seg[seg.length - 1], g = l ? i.x - l.r : 0;
        if (l && g < Math.max(l.h, i.h) * 1.1) {
          l.s += (g > i.h * 0.12 && !/\s$/.test(l.s) && !/^\s/.test(i.s) ? ' ' : '') + i.s;
          l.r = Math.max(l.r, i.x + i.w); l.h = Math.max(l.h, i.h);
        } else seg.push({ s: i.s, x: i.x, r: i.x + i.w, h: i.h, y: r.y });
      });
      return { y: r.y, seg: seg };
    });
  }

  // Plus long bloc de rangées partagé par une même gouttière verticale
  function gutter(R) {
    var best = null, xs = {};
    R.forEach(function (r) { r.seg.forEach(function (s) { xs[Math.round(s.x) - 3] = 1; }); });
    Object.keys(xs).forEach(function (k) {
      var x = +k, a = 0;
      function test(b) {
        var L = [], D = [], lr = -1e9, dl = 1e9;
        for (var i = a; i < b; i++) R[i].seg.forEach(function (s) { if (s.r <= x) { L.push(s); lr = Math.max(lr, s.r); } else { D.push(s); dl = Math.min(dl, s.x); } });
        if (L.length < 2 || D.length < 2 || L.length + D.length < 5 || dl - lr < 9) return;
        var sm = function (A) { return A.filter(function (s) { return SMALL.test(s.s); }).length > A.length * 0.4; };
        if (sm(L) || sm(D)) return; // tableau quantité | ingrédient, ou puces : ce ne sont pas des colonnes
        // les deux colonnes doivent se chevaucher en hauteur
        var top = Math.max(L[0].y, D[0].y), bot = Math.min(L[L.length - 1].y, D[D.length - 1].y);
        if (bot <= top) return;
        var n = Math.min(L.length, D.length) * 100 + (b - a) + (dl - lr) / 1000;
        if (!best || n > best.n) best = { n: n, a: a, b: b, x: x };
      }
      for (var i = 0; i <= R.length; i++) {
        if (i === R.length || R[i].seg.some(function (s) { return s.x < x && s.r > x; })) { if (i > a) test(i); a = i + 1; }
      }
    });
    return best;
  }

  function order(R, out, d) {
    if (!R.length) return;
    var g = d < 6 ? gutter(R) : null;
    if (!g) {
      var L = R.map(function (r) { return { s: r.seg.map(function (s) { return s.s.trim(); }).join(' '), x: r.seg[0].x, r: r.seg[r.seg.length - 1].r, h: Math.max.apply(0, r.seg.map(function (s) { return s.h; })), y: r.y }; });
      out.push(L); return;
    }
    // une rangée du haut occupée d'un seul côté (titre court) reste au-dessus des colonnes
    var a = g.a;
    while (a < g.b - 1 && R[a].seg.length === 1 && R[a].seg[0].h > 1.35 * med(R)) a++;
    order(R.slice(0, a), out, d + 1);
    [1, 0].forEach(function (left) {
      order(R.slice(a, g.b).map(function (r) { return { y: r.y, seg: r.seg.filter(function (s) { return (s.r <= g.x) === !!left; }) }; }).filter(function (r) { return r.seg.length; }), out, d + 1);
    });
    order(R.slice(g.b), out, d + 1);
  }
  function med(R) { var h = []; R.forEach(function (r) { r.seg.forEach(function (s) { for (var i = 0; i < s.s.length; i += 10) h.push(s.h); }); }); h.sort(function (a, b) { return a - b; }); return h[h.length >> 1] || 10; }

  var HEAD = /^(les )?ingredients?\b|^(la |les )?(preparation|instructions?|etapes?|realisation|methode|deroule|notes?|astuces?|conseils?)\b.{0,30}$/;
  function joinLines(B) {
    var out = [], right = Math.max.apply(0, B.map(function (l) { return l.r; })), left = Math.min.apply(0, B.map(function (l) { return l.x; }));
    B.forEach(function (l, i) {
      var p = B[i - 1], s = l.s.replace(/\u00ad/g, '').trim(), q = out[out.length - 1];
      var full = p && p.r > left + (right - left) * 0.72, long = p && p.s.length > 42;
      if (p && q && full && l.y - p.y < 2.1 * Math.max(p.h, l.h) && Math.abs(p.h - l.h) < 0.15 * p.h && !BUL.test(s) && !HEAD.test(P.norm(p.s)) && !HEAD.test(P.norm(s)) &&
          !/[.!?:;]\s*$/.test(p.s) && (long || /^[a-zà-ÿœ(]/.test(s) && !/^\d/.test(s))) {
        if (/[a-zà-ÿ]-$/i.test(q.s) && /^[a-zà-ÿ]/.test(s)) q.s = (/(^|\s)(demi|mi|sous|bain|peut|est|casse|croque|grille|quatre|avant|après)-$/i.test(q.s) || /^(le|la|les|en|y)\b/.test(s) ? q.s : q.s.slice(0, -1)) + s;
        else q.s += ' ' + s;
        return;
      }
      // parenthèse ouverte sur un titre coupé : « Ingrédients (6 / personnes) »
      if (p && q && /\([^)]*$/.test(q.s) && /^[^(]*\)/.test(s) && l.y - p.y < 2.1 * Math.max(p.h, l.h)) { q.s += ' ' + s; return; }
      out.push({ s: s, h: l.h, y: l.y });
    });
    return out;
  }

  // pages : [{ h: hauteur, items: [{ s, x, y (depuis le haut), w, h }] }]
  function recipes(pages) {
    var url = '', count = {}, all = pages.map(function (p) { return rows(p.items); });
    all.forEach(function (R) { var u = {}; R.forEach(function (r) { u[r.seg.map(function (s) { return s.s; }).join(' ').replace(/\d+/g, '#')] = 1; }); Object.keys(u).forEach(function (k) { count[k] = (count[k] || 0) + 1; }); });
    var docs = [], cur = null;
    all.forEach(function (R, pi) {
      var H = pages[pi].h;
      R = R.filter(function (r) {
        var t = r.seg.map(function (s) { return s.s; }).join(' ').trim(), edge = r.y < H * 0.07 || r.y > H * 0.92, m = /https?:\/\/[^\s]+/.exec(t);
        if (m && (edge || m[0].length > t.length * 0.6)) { url = url || m[0]; return false; }
        if (/^(page\s*)?\d{1,3}(\s*(\/|sur)\s*\d{1,3})?$/i.test(t)) return false; // folio ou numéro d'étape isolé
        if (edge && (/^\d\d?\/\d\d?\/\d{2,4}\b/.test(t) || pages.length > 1 && count[t.replace(/\d+/g, '#')] > 1)) return false;
        return true;
      });
      if (!R.length) return;
      var body = med(R), blocks = [], lines = [];
      order(R, blocks, 0);
      blocks.forEach(function (b) { lines = lines.concat(joinLines(b)); });
      var ing = lines.findIndex(function (l) { return /^(les )?ingredients?\b/.test(P.norm(l.s)) && l.s.length < 60; });
      // titre : les plus gros caractères de la page
      var max = 0, ti = -1;
      lines.forEach(function (l, i) { if (l.h > max * 1.04 && /[a-zà-ÿ]{3}/i.test(l.s) && !HEAD.test(P.norm(l.s))) { max = l.h; ti = i; } });
      var big = ti >= 0 && max > body * 1.2, title = '';
      if (big && (!cur || cur.ing && ing >= 0)) {
        title = lines[ti].s; var n = 1;
        while (lines[ti + n] && Math.abs(lines[ti + n].h - max) < max * 0.04 && !HEAD.test(P.norm(lines[ti + n].s))) { title += ' ' + lines[ti + n].s; n++; }
        lines.splice(ti, n);
      }
      if (!cur || title && cur.ing && ing >= 0) { cur = { title: title, L: [], ing: false }; docs.push(cur); }
      if (ing >= 0) cur.ing = true;
      cur.L = cur.L.concat(lines.map(function (l) { return l.s; }));
    });
    return docs.map(function (d) {
      var r = P.fromText((d.title ? d.title + '\n' : '') + d.L.join('\n'));
      if (d.title) r.title = d.title;
      if (r.title.length > 3 && r.title === r.title.toUpperCase()) r.title = r.title[0] + r.title.slice(1).toLowerCase();
      if (!r.url && url && docs.length === 1) { r.url = url; r.src = P.site(url); }
      return r;
    }).filter(function (r) { return r.ings.length || r.steps.length; });
  }

  function read(lib, data) {
    var task = lib.getDocument({ data: data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
    return task.promise.then(function (doc) {
      if (doc.numPages > 300) throw new Error('PDF trop long (300 pages maximum)');
      var pages = [], p = Promise.resolve();
      function one(n) {
        return doc.getPage(n).then(function (pg) {
          var v = pg.getViewport({ scale: 1 });
          return pg.getTextContent().then(function (c) {
            pages.push({ h: v.height, items: c.items.filter(function (i) { return i.str && Math.abs(i.transform[1]) < Math.abs(i.transform[0]) + 0.01; }).map(function (i) {
              var pt = v.convertToViewportPoint(i.transform[4], i.transform[5]);
              return { s: i.str, x: pt[0], y: pt[1], w: i.width, h: Math.hypot(i.transform[2], i.transform[3]) || i.height || 10 };
            }) });
            pg.cleanup();
          });
        });
      }
      for (var n = 1; n <= doc.numPages; n++) p = p.then(one.bind(null, n));
      return p.then(function () {
        var chars = pages.reduce(function (a, g) { return a + g.items.reduce(function (b, i) { return b + i.s.trim().length; }, 0); }, 0);
        task.destroy();
        if (chars < 20) throw new Error('ce PDF est un scan (des images), il ne contient pas de texte à lire');
        return recipes(pages);
      });
    }).catch(function (e) {
      if (/^(ce PDF|PDF )/.test(e && e.message)) throw e; // message déjà clair
      throw new Error(e && e.name === 'PasswordException' ? 'ce PDF est protégé par un mot de passe' : 'PDF illisible ou abîmé');
    });
  }

  var X = { recipes: recipes, read: read };
  if (typeof module !== 'undefined') module.exports = X; else root.PdfText = X;
})(this);
