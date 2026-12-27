"""Crée des PDF de recettes aux mises en page courantes et vérifie leur lecture par l'appli (Node + pdf.js)."""
import json, os, subprocess, sys
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
D = sys.argv[1] if len(sys.argv) > 1 else '/tmp/pdfs'; os.makedirs(D, exist_ok=True)
ING = ['1 pâte brisée', '200 g de lardons fumés', '3 œufs', '20 cl de crème fraîche', '1 pincée de noix de muscade']
ST = ["Préchauffer le four à 180 °C et étaler la pâte dans un moule à tarte beurré en laissant dépasser les bords.",
      "Faire revenir les lardons 5 minutes à la poêle, sans matière grasse, puis les égoutter sur du papier absorbant.",
      "Battre les œufs avec la crème et la muscade, verser sur les lardons répartis au fond et enfourner pour 45 minutes environ."]
li = lambda t, l: f'<{t}>' + ''.join(f'<li>{x}</li>' for x in l) + f'</{t}>'
H = {
 'simple': f'<h1>Quiche lorraine</h1><p>Pour 6 personnes</p><p>Préparation : 15 min</p><p>Cuisson : 45 min</p><h2>Ingrédients</h2>{li("ul", ING)}<h2>Préparation</h2>{li("ol", ST)}',
 'colonnes': f'<h1>Quiche lorraine</h1><p>Préparation : 15 min &nbsp;&nbsp; Cuisson : 45 min</p><div style="display:flex"><div style="width:32%;margin-right:8%"><h2>Ingrédients (6 personnes)</h2>{"".join(f"<p>{x}</p>" for x in ING)}</div><div style="width:60%"><h2>Étapes</h2>{"".join(f"<p>{x}</p>" for x in ST)}</div></div>',
 'tableau': f'<h1>Quiche lorraine</h1><p>Pour 6 personnes</p><p>Temps de préparation 15 min</p><p>Temps de cuisson 45 min</p><h2>Ingrédients</h2><table>' + ''.join(f'<tr><td style="width:120px">{q}</td><td>{n}</td></tr>' for q, n in [('1', 'pâte brisée'), ('200 g', 'de lardons fumés'), ('3', 'œufs'), ('20 cl', 'de crème fraîche'), ('1 pincée', 'de noix de muscade')]) + f'</table><h2>Préparation</h2>{"".join(f"<p>{x}</p>" for x in ST)}',
}
H['livre'] = ''.join(f'<div style="page-break-after:always">{H["colonnes"].replace("Quiche lorraine", t)}</div>' for t in ('Quiche lorraine', 'Quiche aux poireaux et au saumon', 'Tarte fine'))
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page()
    for k, h in H.items():
        g.set_content('<style>body{font:15px sans-serif}</style>' + h)
        g.pdf(path=f'{D}/{k}.pdf', format='A5' if k == 'simple' else 'A4', margin={x: '15mm' for x in ('top', 'bottom', 'left', 'right')}, display_header_footer=k != 'tableau', header_template='<span style="font-size:8px" class="date"></span>', footer_template='<span style="font-size:8px">https://www.marmiton.org/recettes/quiche.aspx &nbsp; <span class="pageNumber"></span>/<span class="totalPages"></span></span>')
    b.close()
c = canvas.Canvas(f'{D}/scan.pdf'); 
from PIL import Image
c.drawImage(ImageReader(Image.new('RGB', (300, 400), 'white')), 50, 50); c.save()
c = canvas.Canvas(f'{D}/verrou.pdf', encrypt='secret'); c.drawString(50, 700, 'Bonjour à tous, voici une recette'); c.save()
open(f'{D}/casse.pdf', 'wb').write(b'%PDF-1.4 rien du tout')
JS = """const L=require('module').createRequire(process.cwd()+'/x.js');const lib=L('./assets/pdfjs.js');lib.GlobalWorkerOptions.workerSrc=process.cwd()+'/assets/pdfjs.worker.js';const X=L('./assets/pdftext.js');const fs=require('fs');
(async()=>{const o={};for(const f of process.argv.slice(1)){try{o[f]=await X.read(lib,new Uint8Array(fs.readFileSync(process.env.D+'/'+f+'.pdf')))}catch(e){o[f]=e.message}}console.log('@@'+JSON.stringify(o))})()"""
r = subprocess.run(['node', *(['-r', './test/vieux-moteur.js'] if os.environ.get('VIEUX') else []), '-e', JS, *H, 'scan', 'verrou', 'casse'], capture_output=True, text=True, env={**os.environ, 'D': D})
if '@@' not in r.stdout: sys.exit(r.stdout + r.stderr)
o = json.loads(r.stdout.split('@@')[1]); bad = 0
for k in H:
    for i, x in enumerate(o[k] if isinstance(o[k], list) else [{}]):
        t = ('Quiche lorraine', 'Quiche aux poireaux et au saumon', 'Tarte fine')[i]
        got = (x.get('title'), x.get('servings'), x.get('prep'), x.get('cook'), x.get('ings'), [s['t'] for s in x.get('steps', [])]); want = (t, 6, 900, 2700, ING, ST)
        if got != want: bad += 1; print('ÉCART', k, i, json.dumps(got, ensure_ascii=False, indent=1))
    if len(o[k]) != (3 if k == 'livre' else 1): bad += 1; print('NOMBRE', k, o[k])
print(o['scan'], '|', o['verrou'], '|', o['casse'])
if 'scan' not in o['scan'] or 'mot de passe' not in o['verrou'] or 'abîmé' not in o['casse']: bad += 1
if bad: sys.exit(f'{bad} écart(s)')
print('PDF : toutes les mises en page sont lues correctement')
