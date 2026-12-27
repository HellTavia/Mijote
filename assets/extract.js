/* Lu dans la page ouverte par l'utilisateur : renvoie la fiche recette publiée par le site (schema.org) */
(function () {
  function isR(n) { return n && typeof n === 'object' && [].concat(n['@type'] || []).some(function (t) { return /(^|\/)Recipe$/i.test(String(t)); }); }
  var found = null;
  function walk(n, d) {
    if (found || !n || typeof n !== 'object' || d > 8) return;
    if (isR(n)) { if (n.recipeInstructions || n.recipeIngredient || n.ingredients) found = n; return; }
    Object.keys(n).forEach(function (k) { walk(n[k], d + 1); });
  }
  document.querySelectorAll('script[type*="ld+json"]').forEach(function (s) {
    if (found) return;
    var t = s.textContent;
    try { walk(JSON.parse(t), 0); } catch (e) {
      try { walk(JSON.parse(t.replace(/[\u0000-\u001f]+/g, ' ')), 0); } catch (e2) { /* bloc illisible */ }
    }
  });
  if (!found) {
    var el = document.querySelector('[itemtype*="schema.org/Recipe"]');
    if (el) {
      var all = function (p) { return [].slice.call(el.querySelectorAll('[itemprop="' + p + '"]')); };
      var val = function (p) { var e = all(p)[0]; return e ? (e.getAttribute('content') || e.getAttribute('datetime') || e.getAttribute('src') || e.innerText || '').trim() : ''; };
      found = {
        '@type': 'Recipe', name: val('name') || document.title, image: val('image'), recipeYield: val('recipeYield'),
        prepTime: val('prepTime'), cookTime: val('cookTime'), totalTime: val('totalTime'),
        recipeIngredient: all('recipeIngredient').concat(all('ingredients')).map(function (e) { return e.innerText; }),
        recipeInstructions: all('recipeInstructions').map(function (e) { return e.innerText; })
      };
      if (!found.recipeIngredient.length && !found.recipeInstructions.length) found = null;
    }
  }
  if (!found) return '';
  if (!found.image) { var o = document.querySelector('meta[property="og:image"]'); if (o) found.image = o.content; }
  return JSON.stringify({ url: location.href.split('#')[0], recipe: found });
})()
