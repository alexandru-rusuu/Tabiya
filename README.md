# Tabiya: șah cu o antrenoare care îți explică tot

Joci șah cu **Tabiya**, un pion cu personalitate care joacă la ratingul pe care îl alegi, de la **250 la 3200**. **Stockfish** rulează direct în browser, analizează fiecare mutare, iar Tabiya îți spune cât de bună a fost și **de ce**.

## Ce face

- **O singură adversară, orice nivel:** alegi ratingul cu un cursor (pași de 50) sau cu scurtăturile 400 … 3200+. Sub ~1000 greșește ca un începător, iar la 3200 joacă Stockfish la putere mare. Tonul comentariilor se schimbă cu nivelul: e blândă cu începătorii și tehnică la nivel înalt.
- **Clasificarea fiecărei mutări:** Briliantă `!!`, Grozavă `!`, Cea mai bună `★`, Excelentă `✓`, Bună `•`, Teorie `T`, Imprecizie `?!`, Greșeală `?`, Ocazie ratată `×`, Gafă `??`. Și mutările lui Tabiya primesc notă, după ce ai mutat tu.
- **Explicații pentru orice situație.** Un motor de motive tactice și poziționale recunoaște:
  - tactica: furculițe, legări (absolute și relative), frigări, atacuri și șahuri descoperite, șah dublu, eliminarea apărătorului, piese neapărate, capturi și schimburi (egale, câștigate, când ești în avantaj sau în dezavantaj);
  - regele: rocadă, pierderea dreptului la rocadă, luft, slăbirea scutului de pioni, mat pe ultima linie, regele activ în final;
  - poziția: dezvoltare, centru, avanpost, coloane deschise și semideschise, linia a 7-a, fianchetto, perechea de nebuni, pioni dublați, izolați și liberi, promovare și subpromovare, en passant;
  - greșelile de deschidere: dama scoasă devreme, aceeași piesă mutată de două ori, calul pe margine;
  - finalul de partidă: mat (sufocat, pe ultima linie, cu dama, cu pionul), pat, repetare, material insuficient, singura mutare legală, ieșirea din șah.

  Pentru fiecare mutare primești ce ai făcut, ce ai scăpat din vedere (amenințări ignorate sau parate), refutarea concretă cu varianta și bilanțul de material, mutarea mai bună și de ce, plus o lecție scurtă.
- **Reîncearcă:** după o greșeală jocul se oprește. Poți încerca altă mutare, poți vedea mutarea bună (săgeată verde, cu răspunsul lui Tabiya în roșu) sau poți continua.
- **Indiciu** în doi pași (întâi piesa, apoi mutarea), **Înapoi**, **Întoarce tabla**, **Copiază PGN**, **Abandon**.
- **Grafic de evaluare** sub tablă: e clicabil și are puncte colorate la momentele importante. Ai și o foaie de joc cu numele deschiderii.
- **Rezumat la final:** precizia ta și a lui Tabiya, numărul de mutări din fiecare categorie și „momentele de revăzut”.
- **Aspect:**
  - 9 teme de tablă: Nuc, Marmură, Ocean, Corai, Ardezie, Lavandă, Cireș, Salvie, Noapte;
  - 10 seturi de piese;
  - mod luminos sau întunecat;
  - coordonate, puncte pentru mutările legale, animații și sunete, fiecare cu opțiunea lui.
- Setările și partida în curs se păstrează în browser (localStorage). Merge și pe telefon.

## Cum pornești

Ai nevoie de [Node.js](https://nodejs.org) (orice versiune recentă).

```powershell
npm start
```

Apoi deschide http://localhost:8080. Pe Windows poți da și dublu-click pe `start.bat`.

> Aplicația trebuie servită printr-un server: Stockfish rulează într-un Web Worker, care nu pornește dacă deschizi `index.html` direct din fișier.

Nu e nevoie de `npm install`: fișierele de care are nevoie browserul sunt deja în `vendor/` și `assets/`. Dacă actualizezi pachetele, rulează `npm install`, apoi `npm run vendor`.

Scurtături de tastatură: `←` și `→` pentru revizuire, `H` pentru indiciu, `F` pentru întoarcerea tablei.

## Cum funcționează

| Fișier | Rol |
| --- | --- |
| `js/engine.js` | Stockfish (UCI) într-un Web Worker, cu o coadă de analize |
| `js/analysis.js` | Procent de câștig, clasificarea mutărilor, detecția sacrificiilor, precizia |
| `js/chesslib.js` | Utilitare de poziție: piese atacate, legări, structura de pioni, simularea variantelor, bilanț material |
| `js/motifs.js` | Recunoașterea motivelor tactice și poziționale ale unei mutări |
| `js/explain.js` | Textele în română: explicații, amenințări, indicii, lecții |
| `js/tabiya.js` | Personajul: parametrii de joc pe rating, tonul vocii, portretul SVG cu expresiile lui |
| `js/bot.js` | Cum alege Tabiya mutarea (MultiPV + alegere ponderată + greșeli „omenești”) |
| `js/openings.js` | Carte de deschideri cu nume, pentru mutările „de teorie” |
| `js/board.js` | Tabla: click și drag, animații (fiecare piesă alunecă la locul ei, capturile se estompează), săgeți, insigne |
| `js/sound.js` | Sunete sintetizate: lemn pe lemn pentru mutări, impact dublu la captură, clopoțel la șah, marimbă pentru momentele importante |
| `js/main.js` | Fluxul jocului și interfața |

**Clasificarea** compară procentul de câștig după cea mai bună mutare cu cel după mutarea ta (formula de la lichess). Pragurile:

| Pierdere de procent | Notă |
| --- | --- |
| sub 2% | Excelentă |
| sub 5% | Bună |
| sub 10% | Imprecizie |
| sub 20% | Greșeală |
| 20% sau mai mult | Gafă |

Etichetele speciale:
- **Ocazie ratată:** Tabiya greșise, dar n-ai profitat.
- **Grozavă:** singura mutare bună, pentru că a doua variantă era mult mai slabă.
- **Briliantă:** un sacrificiu corect.

**Nivelul lui Tabiya** se reglează din adâncimea căutării, din câte variante ia în calcul, din cât de „atent” alege între ele și din cât de des joacă o mutare necalculată.

## Licențe

- Stockfish.js (`vendor/stockfish/`) e sub GPLv3; vezi `vendor/stockfish/Copying.txt`.
- chess.js (`vendor/chess.js`) e sub BSD-2; vezi `vendor/chess.js.LICENSE`.
- Seturile de piese (`assets/pieces/`) vin din proiectul lichess. Fiecare are licența lui, listată în `assets/pieces/LICENSES.md`; unele sunt doar pentru uz necomercial.
- Fonturile Sora și Inter (`assets/fonts/`) sunt sub SIL Open Font License.
