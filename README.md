# Tabiya — șah cu antrenor

Joci șah cu un antrenor-personaj. **Stockfish** (rulează direct în browser) analizează fiecare mutare, iar antrenorul îți spune cât de bună a fost și **de ce**.

## Ce face

- **9 antrenori** cu rating și personalitate: Tudor (400), Ilinca (700), Nea Vasile (1000), Maria (1200), Radu (1500), Elena (1800), Andrei (2100), Prof. Costin (2500), Stocky (3000+).
- **Clasificarea fiecărei mutări:** Briliantă `!!`, Grozavă `!`, Cea mai bună `★`, Excelentă, Bună, Teorie 📖, Imprecizie `?!`, Greșeală `?`, Ocazie ratată `✗`, Gafă `??`.
- **Explicații în română:**
  - ce face mutarea ta (dezvoltare, centru, atac, furculiță, rocadă, șah, captură…);
  - de ce e greșită: ce răspuns are antrenorul, varianta concretă și ce material pierzi (sau matul pe care îl permiți);
  - ce era mai bine și ce câștigai cu acea mutare;
  - ce a jucat antrenorul și ce amenință.
- **Reîncearcă:** după o greșeală jocul se oprește și poți încerca altă mutare, vezi cea mai bună mutare (săgeată verde, cu răspunsul antrenorului în roșu) sau poți continua.
- **Indiciu** în doi pași (întâi piesa, apoi mutarea), **Înapoi** (iei mutarea înapoi), bară de evaluare, revizuirea partidei (click pe mutări sau ← / →).
- **Rezumat la final:** precizia ta și a antrenorului, plus câte mutări din fiecare categorie.

## Cum pornești

Ai nevoie de [Node.js](https://nodejs.org) (orice versiune recentă).

```powershell
npm start
```

Apoi deschide http://localhost:8080. Pe Windows poți da și dublu-click pe `start.bat`.

> Aplicația trebuie servită printr-un server: Stockfish rulează într-un Web Worker, care nu pornește dacă deschizi `index.html` direct din fișier.

Nu e nevoie de `npm install`: fișierele de care are nevoie browserul sunt deja în `vendor/`. Dacă actualizezi pachetele, rulează `npm install`, apoi `npm run vendor`.

## Cum funcționează

| Fișier | Rol |
| --- | --- |
| `js/engine.js` | Stockfish (UCI) într-un Web Worker, cu o coadă de analize |
| `js/analysis.js` | Procent de câștig, clasificarea mutărilor, detecția sacrificiilor, precizia |
| `js/explain.js` | Explicațiile în română (idei de mutare, refutări, bilanț material) |
| `js/bot.js` | Cum alege antrenorul mutarea în funcție de rating |
| `js/coaches.js` | Personajele, avatarurile și parametrii de joc |
| `js/openings.js` | O mică carte de deschideri, pentru mutările „de teorie” |
| `js/board.js`, `js/pieces.js` | Tabla (click și drag), săgeți, insigne, piese SVG |
| `js/main.js` | Fluxul jocului și interfața |

**Clasificarea** compară procentul de câștig după cea mai bună mutare cu cel după mutarea ta (formula de la lichess). Pragurile: sub 2% Excelentă, sub 5% Bună, sub 10% Imprecizie, sub 20% Greșeală, peste Gafă. „Ocazie ratată” înseamnă că antrenorul greșise și n-ai profitat. „Grozavă” înseamnă singura mutare bună (a doua variantă era cu mult mai slabă). „Briliantă” e un sacrificiu corect.

**Antrenorii slabi** caută la adâncime mică, aleg uneori o mutare mai slabă dintre variantele motorului și, din când în când, joacă „omenește” o mutare necalculată.

## Licențe

- Stockfish.js (`vendor/stockfish/`) — GPLv3, vezi `vendor/stockfish/Copying.txt`.
- chess.js (`vendor/chess.js`) — BSD-2, vezi `vendor/chess.js.LICENSE`.
