# How the rating estimate works

After a game Tabiya says what rating it looked like. The number comes from your moves alone: how much of your winning chances each one gave away, in the opening, the middlegame and the ending. The result and the opponent do not count.

**The data:** 8,266 rated games from the [Lichess open database](https://database.lichess.org) (CC0, November 2026) that Lichess had analysed with Stockfish. The formula was fitted on the 6,521 sides played at rapid or slower with at least eight real decisions. The games themselves are not part of this repository.

**What does not count:** book moves, moves after a hint, and positions that were already decided. A mistake you took back does count.

## How far off it is

Checked on games the formula had not seen, for ratings from 700 to 2200. Several games together means games by different people of the same rating.

| Games | Typical error | Truth inside the shown range |
| --- | --- | --- |
| 1 | 374 | 63% |
| 5 | 257 | 63% |
| 10 | 207 | 63% |
| 20 | 164 | 60% |

These are with a spread of 664 for one game. The app uses 720, which makes its ranges a little wider: run on 2,226 sides rated 700 to 2200, the shipped code had the true rating inside its range 70% of the time, and 71% for sets of 15 games. That is the "two times out of three" it aims for.

One game says little about anybody, so the app always shows the range. It starts from the guess that you are around 1300, and moves away from that as games come in: strong players read too low at first (someone rated 1900 by about 500 points after one game, 150 to 200 after twenty), and beginners a little too high.

## What it does not mean

- It is the scale of **Lichess rapid** ratings. Chess.com and FIDE numbers are usually different.
- The people in the data had a clock and a human opponent. You have neither here.
- Tabiya's own levels are on [another scale](calibration.md), so "1200" on the slider and "1200" in the estimate are not the same thing.
- Lichess's analysis is deeper than the app's. On 64 sides graded by both, the app found 4.4% lost per move where Lichess found 4.7%.

## Strong and weak sides

Six parts of your play (the three phases, taking what the other side gives away, the moves right after a mistake, and winning positions) are compared with the average of people at your estimated rating. "Weaker" or "better" is only said when the difference is larger than its own margin of error and there are at least twelve such moves.

## Repeating it

```powershell
node scripts/estimate-data.mjs lichess_db_standard_rated_2026-11.pgn.zst human.jsonl
python scripts/estimate-fit.py human.jsonl
```
