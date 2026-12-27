# Mijote

Appli Android de cuisine pas à pas : recettes importées, minuteurs par étape, progression gardée. Android 8 et plus. Aucun compte, aucune pub, aucune bibliothèque Android.

## Pourquoi cette appli

Suivre une recette sur un site de cuisine, c'est chercher l'étape au milieu des
publicités, avec un écran qui s'éteint et des mains pleines de farine. Mijote garde la
recette et enlève le reste : **une étape à la fois**, avec les ingrédients dont elle a
besoin et le minuteur qui va avec.

## Comment ça marche

1. **Importer** : la plupart des sites décrivent leurs recettes dans un format standard
   caché dans la page (schema.org). Mijote lit ce format. Pour un texte ou un PDF, elle
   repère les ingrédients et les étapes d'après la mise en forme.
2. **Découper** : chaque étape devient un écran. L'appli y rattache les ingrédients
   cités et transforme les durées (« 25 minutes ») en boutons de minuteur.
3. **Cuisiner** : les minuteurs sont confiés aux alarmes d'Android, donc ils sonnent
   même appli fermée. La progression est enregistrée à chaque étape.

L'interface est une page web embarquée (`assets/`), avec une petite partie Java pour les
alarmes, la voix et les fichiers. Internet ne sert qu'à chercher et importer.

**État du projet** : version 1.1. L'analyse des recettes est testée automatiquement.
L'import dépend de la mise en page des sites, qui peut changer.

## Fonctions
- Pas à pas : une étape par écran, ingrédients utiles à l'étape, écran allumé, lecture à voix haute, reprise là où on s'est arrêté.
- Minuteurs : les durées écrites dans la recette deviennent des boutons. Plusieurs à la fois, ils sonnent même appli fermée ou écran éteint.
- Recherche sur Marmiton, Cuisine AZ, 750g et Journal des Femmes dans un navigateur intégré, puis import en un bouton.
- Import par lien, menu Partager, texte collé, ou fichier PDF, DOCX, TXT, HTML, JSON (schema.org). Les PDF scannés (images) ne sont pas lus.
- Portions ajustables, liste de courses, notes, sauvegarde en JSON, thème clair ou sombre.

Les recettes importées appartiennent à leurs auteurs : l'import est prévu pour un usage personnel.

## Compiler
JDK 17+, `zip`, SDK Android (build-tools 36, platform 36), puis `./build.sh`. Pas de Gradle.

La signature lit `mijote.jks` et `signature.properties` (`motdepasse=...`), à garder hors du dépôt. Pour créer une clé :

    keytool -genkeypair -keystore mijote.jks -alias mijote -keyalg RSA -keysize 3072 -validity 12000

Une mise à jour doit être signée avec la même clé que la version installée. Les adresses de recherche des sites sont dans `SITES`, au milieu de `assets/app.js`.

## Tests
`node test/parse.test.js`, `python3 test/pdf.py` et `python3 test/ui.py captures` (Playwright).

## Licence

Copyright (C) 2026 fLO

Mijote est un logiciel libre : tu peux le redistribuer et le modifier selon les termes de la **GNU General Public License**, version 3 ou, à ton choix, toute version ultérieure. Il est fourni **sans aucune garantie**. Le texte complet est dans [LICENSE](LICENSE).

En résumé : chacun peut utiliser, étudier, modifier et partager ce projet, à condition que toute version redistribuée reste sous la même licence, avec son code source.

Deux éléments gardent leur propre licence :

- Lecture des PDF : pdf.js 3.11.174 (Mozilla, converti avec `esbuild --target=chrome70` pour les vieux WebView), Apache 2.0, voir `LICENSE-pdfjs.txt`.
- Police Bricolage Grotesque : SIL Open Font License 1.1.
