# Tabiya: learn chess, one square at a time

You play chess against **Tabiya**, the club's spare pawn, who plays at the rating you choose, from **400 to 3000**. **Stockfish** runs right in your browser and analyses every move, and Tabiya tells you how good it was and **why**.

**Play it online:** https://alexandrusu.me/Tabiya/

## The course

- **The front page is a chess board, and the board is the course:** 64 squares, 64 short lessons, from how a rook walks (b1) to how a rook ending is won (e7). A finished square gets its piece.
- **You learn on the board:** tap squares, take pieces, find moves, play openings move by move, and finish endings against Stockfish.
- **Practice:** original puzzles by theme, three daily ones, and the ones you missed until you get them.
- **Time scramble:** three minutes, as many positions as you can; good moves in a row win time, a wrong one costs ten seconds. A challenge link gives a friend the same positions, without a server: the seed is in the link.
- **Today's three** can be shared without spoiling them, and days in a row forgive one missed day a week.
- **Free, no account, no server.** Everything runs in the browser. Progress stays on the device and can be saved to a file and opened elsewhere.

Every exercise is checked by Stockfish (`npm run check`). The puzzles come from games between Tabiya's own bots: `scripts/mine-puzzles.mjs` finds positions with one winning move and `scripts/build-puzzles.mjs` sorts them into `js/puzzles.js`.

The voice is recorded ahead of time: `scripts/voice-lines.mjs` lists every phrase, `npm run voice` records the missing ones into `assets/voice/` (setup is at the top of `scripts/build-voice.mjs`), and `npm test` fails if a line in the course has no recording.

## Playing the coach

- **One opponent, any level:** pick the rating with a slider (steps of 50) or with the shortcuts. Below ~1000 Tabiya makes beginner mistakes; at 3000 it plays the best move of a depth-16 Stockfish search. The tone changes with the level: gentle with beginners, technical at the top.
  The slider is calibrated with real games against Stockfish at known strengths. That is an engine scale, not FIDE or online ratings, and below 1320 it is extrapolated: see [docs/calibration.md](docs/calibration.md).
- **Every move graded:** Brilliant `!!`, Great `!`, Best `★`, Excellent `✓`, Good `•`, Book `B`, Inaccuracy `?!`, Mistake `?`, Missed win `×`, Blunder `??`. Tabiya's own moves are graded too, once you have replied.
- **Explanations for every situation.** A tactical and positional motif engine recognises:
  - tactics: forks, pins (absolute and relative), skewers, discovered attacks and checks, double check, removing the defender, hanging pieces, captures and trades (even, winning, when ahead or behind);
  - the king: castling, losing castling rights, luft, weakening the pawn shield, back-rank weakness, an active king in the endgame;
  - the position: development, the centre, outposts, open and half-open files, the 7th rank, fianchetto, the bishop pair, doubled, isolated and passed pawns, promotion and underpromotion, en passant;
  - opening mistakes: early queen, moving the same piece twice, a knight on the rim;
  - the end of the game: mate patterns (smothered, back-rank, queen, pawn), stalemate, repetition, insufficient material, the only legal move, getting out of check.

  For every move you get what you did, what you overlooked (threats you ignored or stopped), the concrete refutation with the line and the material balance, the better move and why, plus a short lesson. If Tabiya announces a strong reply and then fails to play it, you are told so.
- **Retry:** after a mistake the game pauses. You can try another move, see the best move (green arrow, with Tabiya's reply in red) or carry on.
- **Hint** in two steps (first the piece, then the move), **Undo**, **Flip board**, **Copy PGN**, **Resign**.
- **Evaluation graph** under the board: clickable, with coloured dots at the key moments. There is also a move list with the opening name (more than 500 named lines, whatever the move order).
- **Progress and training:** finished games are kept on your device, with your accuracy over time and most common mistakes. Your mistakes, including the ones you took back, become puzzles that return at growing intervals.
- **Voice:** a natural English voice reads the comments and the lessons. Every phrase was recorded once with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0, voice "Fable"), and the page fetches only the few it needs.
- **Ask Tabiya** during a game: what the plan is, who is better and why, what you should look at. Answers are worked out from the position.
- **Review games from anywhere:** paste a PGN from Chess.com, Lichess or your own scoresheet. Every move is graded and explained on your device, without limits, and your mistakes become puzzles. After any game, one button walks you through your mistakes one by one.
- **The character:** an anime-style portrait with ten expressions, a scarf that gains a stripe for each finished row, and a nap if you think for too long.
- **Installable, works offline** after the first visit.
- **What was that worth?** After each game, a rating estimate fitted on thousands of real Lichess games, with its margin of error, and what it would have been without your worst move. Over several games it shows which part of your play is behind the rest: see [docs/estimate.md](docs/estimate.md).
- **Switch chairs:** on any mistake in a review, take the other side and punish it yourself, or try the position again.
- **Read my mind:** Tabiya stops before a reply that matters and you play it.
- **Your own arrows:** drag with the right mouse button to draw one, right-click a square to mark it. Shift, Ctrl and Alt change the colour; a left click or a move clears them.
- **End-of-game summary:** your accuracy and Tabiya's, the number of moves in each category and "moments to review".
- **Appearance:**
  - 10 board themes: Club mat, Walnut, Marble, Ocean, Coral, Slate, Lavender, Cherry, Sage, Night;
  - 6 piece sets;
  - light or dark mode;
  - coordinates, legal-move dots, animations and sounds, each with its own switch.
- Smooth piece animations (captured pieces fade out, a piece dropped on an illegal square slides back) and synthesised sounds (wood on wood, a heavier double knock for captures, a bell for check, marimba for the big moments).
- Settings and the game in progress are kept in your browser (localStorage). Works on phones too: the commentary sits right under the board.

## The scouting report

`scout.html` takes a Lichess or Chess.com username, reads the last 20 public games and writes the page an opponent would want: the squares where pieces get lost, the opening to steer for, where the clock goes, and each moment to replay on the board. If the games are yours, the mistakes go into your practice.

This is the only feature that talks to another site. The request goes from the visitor's browser straight to `lichess.org` or `api.chess.com`; nothing passes through a server of ours. The same goes for "Find my games" in the review. A PGN file works without any of it.

## Chess by post

`post.html` plays a whole game between two people through links. Every link carries the moves so far, so there is no account, no server and nothing stored outside the two browsers.

## Running it locally

You need [Node.js](https://nodejs.org) (any recent version).

```powershell
npm start
```

Then open http://localhost:8080. On Windows you can also double-click `start.bat`.

> The app has to be served by a web server: Stockfish runs in a Web Worker, which won't start if you open `index.html` straight from disk.

No `npm install` is needed: the files the browser needs are already in `vendor/` and `assets/`. If you update the packages, run `npm install`, then `npm run vendor`.

The server only listens on your own machine. To open it from a phone on the same network, start it with `HOST=0.0.0.0`. It serves only the public files (never `.git`, `node_modules` or the source tooling), caches `vendor/` and `assets/` for a week and answers repeat visits with ETags.

Keyboard shortcuts: `←` and `→` to step through the game, `H` for a hint, `F` to flip the board.

## Deployment

Every push to `main` publishes the site to GitHub Pages through `.github/workflows/pages.yml`. The app is fully static, so nothing else is needed.

## How it works

| File | Role |
| --- | --- |
| `js/engine.js` | Stockfish (UCI) in a Web Worker, with an analysis queue and a watchdog that restarts a stuck engine |
| `js/analysis.js` | Win percentage, move classification, sacrifice detection, accuracy |
| `js/chesslib.js` | Position helpers: attacked pieces, pins, pawn structure, playing out lines, material balance |
| `js/motifs.js` | Recognises the tactical and positional motifs of a move |
| `js/explain.js` | The English text: explanations, threats, hints, lessons |
| `js/tabiya.js` | The character: playing strength by rating, way of talking, the SVG portrait and its expressions |
| `js/bot.js` | How Tabiya picks a move (MultiPV + weighted choice + "human" mistakes) |
| `js/openings.js` | The opening book with names, for "book" moves |
| `js/board.js` | The board: click and drag, animations, arrows, badges |
| `js/sound.js` | Synthesised sounds |
| `js/history.js` | Stored games, progress and puzzles from your mistakes |
| `js/a11y.js` | Keyboard and screen-reader support |
| `js/pwa.js`, `sw.js` | Installing, offline play and updates |
| `js/lessons.js`, `js/puzzles.js` | The course and the puzzles |
| `js/learn.js`, `js/home.js`, `js/course.js`, `js/demo.js` | Lesson and puzzle player, front page, progress, the example review |
| `js/main.js` | The game against the coach |

**Classification** compares the win percentage after the best move with the one after your move (the lichess formula). The thresholds:

| Win % lost | Grade |
| --- | --- |
| under 2% | Excellent |
| under 5% | Good |
| under 10% | Inaccuracy |
| under 20% | Mistake |
| 20% or more | Blunder |

The special labels:
- **Missed win:** Tabiya slipped, but you didn't punish it.
- **Great:** the only good move; the second-best line was much worse.
- **Brilliant:** a sound sacrifice.

**Tabiya's strength** is set through the search depth, how many lines are considered, how "carefully" one is picked and how often Tabiya plays an uncalculated move.

## License

Tabiya is free software under the **GNU General Public License v3.0 or later** (see `LICENSE`), the same license as Stockfish.

- Stockfish.js (`vendor/stockfish/`) is GPLv3; see `vendor/stockfish/Copying.txt`.
- chess.js (`vendor/chess.js`) is BSD-2; see `vendor/chess.js.LICENSE`.
- The piece sets (`assets/pieces/`) come from the lichess project. Each has its own license, listed in `assets/pieces/LICENSES.md`. The default set (cburnett) is GPLv2+. All of them allow commercial use under their terms.
- Tabiya's portrait (`assets/tabiya/`) was generated with the open model Animagine XL 4.0; see `assets/tabiya/README.md`.
- The Archivo font (`assets/fonts/`) is under the SIL Open Font License.
