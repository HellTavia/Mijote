"""Parcours complet de l'interface dans Chromium, avec une doublure du pont Android."""
import json, os, sys, functools, http.server, threading
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory='assets'))
threading.Thread(target=srv.serve_forever, daemon=True).start()
MOCK = """window.calls=[];(function(){var T=[],id=1;function e(){setTimeout(function(){App.on('timers',JSON.parse(JSON.stringify(T)))},0)}
var o={read:k=>localStorage[k]||'',write:(k,v)=>{localStorage[k]=v;return true},timers:()=>JSON.stringify(T),systemDark:()=>false,
startTimer:(l,r,s,d)=>{T.push({id:id++,label:l,rid:r,step:s,dur:d,end:Date.now()+d*1000,state:'run'});e()},
timer:(w,i)=>{var t=T.find(x=>x.id===i);if(!t)return;if(w=='stop')T=T.filter(x=>x!==t);if(w=='pause'){t.left=t.end-Date.now();t.state='pause'}if(w=='resume'){t.end=Date.now()+t.left;t.state='run'}if(w=='plus'){t.end=Math.max(Date.now(),t.end||0)+60000;t.state='run'}if(w=='ring')t.state='ring';e()}};
window.Native=new Proxy(o,{get:(t,k)=>t[k]||((...a)=>{calls.push([k,...a])})})})();"""
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 384, 'height': 780}, device_scale_factor=2); g = c.new_page()
    errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None)
    g.add_init_script(MOCK); g.goto(f'http://127.0.0.1:{srv.server_port}/index.html'); g.wait_for_timeout(300)
    shot = lambda n: (g.wait_for_timeout(150), g.screenshot(path=f'{OUT}/{n}.png'))
    T = lambda s: g.locator(s).inner_text(); K = lambda a: g.locator(f'[data-a={a}]').first.click()
    g.click('[data-a=open]'); assert 'Crêpes' in T('#view h1'); shot('1-recette')
    g.click('.portion [data-d="1"]'); g.click('.portion [data-d="1"]'); assert '375 g de farine' in T('#view'), T('#view')
    K('cook'); g.locator('[data-a=ingck]').first.click(); assert g.locator('.row.on').count() == 1; shot('2-mise-en-place')
    K('next'); assert 'Étape 1 sur 6' in T('.where'); assert '375 g de farine' in T('.need')
    K('next'); K('next'); assert 'Repos' in T('.start'); g.click('[data-a=start]'); g.wait_for_timeout(100); assert T('.clock .big') in ('1:00:00', '59:59'); 
    K('next'); assert g.locator('.chip').count() == 1; g.click('[data-a=start]'); g.wait_for_timeout(1300); assert T('.clock .big').startswith('1:5'); shot('3-minuteurs')
    g.locator('[data-w=pause]').click(); g.wait_for_timeout(100); a = T('.clock .big'); g.wait_for_timeout(1200); assert T('.clock .big') == a; g.locator('[data-w=resume]').click()
    g.wait_for_timeout(100); K('over'); shot('4-progression'); assert g.locator('.ov.done').count() == 3; assert g.evaluate('App.back()') is True
    g.evaluate("Native.timer('ring',2)"); g.wait_for_timeout(150); assert "C’est prêt" in T('.ring').replace("C’EST PRÊT", "C’est prêt"); shot('5-sonnerie'); K('ringstop'); g.wait_for_timeout(100); assert g.locator('.ring').count() == 0
    # fermeture brutale puis reprise
    g.reload(); g.wait_for_timeout(300); assert 'étape 4 sur 6' in T('.live'); shot('6-accueil')
    g.click('.live'); K('next'); K('next'); K('next'); assert 'Bon appétit' in T('#view'); g.fill('#note', 'Parfaites'); K('finish'); assert g.locator('.live').count() == 0
    # import depuis un site : extracteur réel sur des pages types
    L = {'@context': 'https://schema.org', '@graph': [{'@type': 'BreadcrumbList'}, {'@type': 'Recipe', 'name': "Boeuf <img src=x onerror=alert(1)> bourguignon", 'recipeYield': '6 personnes', 'prepTime': 'PT30M', 'cookTime': 'PT3H', 'recipeIngredient': ['1,5 kg de boeuf', '75 cl de vin rouge', '4 carottes'], 'recipeInstructions': [{'@type': 'HowToStep', 'text': 'Faire revenir le boeuf 10 min.'}, {'@type': 'HowToStep', 'text': 'Ajouter le vin et les carottes, laisser mijoter 2 h 30 à 3 h.'}]}]}
    q = c.new_page(); js = open('assets/extract.js').read()
    q.set_content('<h1>x</h1>'); assert q.evaluate(js) == ''
    q.set_content('<script type="application/ld+json">{bad</script><script type="application/ld+json">' + json.dumps(L).replace('</', '<\\/') + '</script>'); d = q.evaluate(js); assert 'bourguignon' in d
    q.set_content('<div itemscope itemtype="http://schema.org/Recipe"><h1 itemprop="name">Soupe</h1><li itemprop="recipeIngredient">1 poireau</li><p itemprop="recipeInstructions">Cuire 20 min</p></div>'); m = q.evaluate(js); assert 'poireau' in m; q.close()
    g.evaluate('d=>App.on("web",d)', json.loads(d)); assert 'bourguignon' in T('#view h1') and '6 portions' in T('.portion'); assert '10 min' in g.locator('.t').first.inner_text()
    g.evaluate('d=>App.on("web",d)', json.loads(d)); g.evaluate('App.back()'); assert g.locator('.card').count() == 2
    g.evaluate('d=>App.on("web",d)', dict(json.loads(m), url='https://www.750g.com/soupe-r1.htm')); assert 'Soupe' in T('#view h1')
    # PDF : lecture réelle par pdf.js, relecture dans l'éditeur, message si scan
    import base64
    for f in ('colonnes', 'scan', 'livre'):
        data = base64.b64encode(open(f'/tmp/pdfs/{f}.pdf', 'rb').read()).decode()
        g.route(f'**/pdf/{f}', (lambda d: lambda r: r.fulfill(body=base64.b64decode(d), content_type='application/pdf'))(data))
    pdf = lambda f: g.evaluate("f=>App.on('files',[{name:f+'.pdf',pdf:f}])", f)
    n0 = g.evaluate("JSON.parse(Native.read('recettes')).length")
    pdf('colonnes'); g.wait_for_selector('#e-title', timeout=15000); assert g.input_value('#e-title') == 'Quiche lorraine' and '3 œufs' in g.input_value('#e-i'); shot('12-pdf'); K('save'); assert 'Quiche' in T('#view h1')
    pdf('scan'); g.locator("#toast", has_text="scan").wait_for(state="attached", timeout=15000); shot('13-scan')
    pdf('livre'); g.locator("#toast", has_text="2 recettes importées, 1 déjà").wait_for(state="attached", timeout=15000)
    # on remet la base comme avant pour la suite du parcours
    g.evaluate("n=>{localStorage.recettes=JSON.stringify(JSON.parse(localStorage.recettes).slice(0,n))}", n0); g.reload(); g.wait_for_timeout(300)
    # fichiers, édition, sauvegarde aller-retour
    g.evaluate("App.on('files',[{name:'a.txt',text:'Riz au lait\\nIngrédients\\n1 l de lait\\n150 g de riz\\nPréparation\\nCuire 35 min.'}])"); assert 'Riz au lait' in T('#view h1')
    K('edit'); g.fill('#e-title', 'Riz au lait vanille'); g.evaluate('App.back()'); assert 'Quitter sans' in T('.sheet'); g.locator('.sheet [data-a=save]').click(); assert 'vanille' in T('#view h1')
    K('toshop'); g.evaluate('App.back()'); g.click('[data-v=shop]'); assert '150 g de riz' in T('#view'); g.locator('[data-a=shopck]').first.click(); shot('7-courses'); K('shopclean'); assert g.locator('[data-a=shopck]').count() == 1
    g.click('[data-v=find]'); shot('8-chercher'); g.fill('#term', 'tarte aux pommes'); g.locator('[data-a=search]').nth(1).click(); g.locator('[data-i=all]').click(); br = g.evaluate("calls.filter(x=>x[0]=='browse')"); assert 'aqt=tarte%20aux%20pommes' in br[0][1]; print(br)
    g.click('[data-v=set]'); shot('9-reglages'); g.click("[data-a=export]"); bk = g.evaluate("calls.find(x=>x[0]=='export')[2]"); g.click('text=Sombre')
    n = len(json.loads(bk)['recipes']); assert n == 4; g.evaluate('t=>App.on("files",[{name:"s.json",text:t}])', bk); assert g.locator('.card').count() == 4; assert 'déjà' in T('#toast')
    g.click('.card >> nth=0'); K('cook'); K('next'); shot('10-sombre')
    for w in (320, 800):
        g.set_viewport_size({'width': w, 'height': 700}); assert g.evaluate('document.documentElement.scrollWidth<=innerWidth'); shot(f'11-{w}')
    g.evaluate('App.back()'); g.evaluate('App.back()'); g.click('[data-a=add]'); g.click('[data-a=new]'); assert g.evaluate('App.back()') is True
    assert g.evaluate('App.back()') in (True, False); assert not errs, errs; print('Interface : parcours complet OK')
