# How the rating slider was calibrated

Tabiya's levels were measured by playing them against opponents of known strength, exactly as the app plays them: same engine build, same search settings, same move-choice code.

**Reference opponents:** Stockfish 19 with `UCI_LimitStrength` at `UCI_Elo` 1320 to 3190, plus two very weak players (random moves, and "take the most valuable piece") to reach below 1320. All ratings are fitted together from all 1035 games, with the Stockfish ones held fixed.

## Result for the shipped settings (set `v2`)

| Slider | Measured | Games |
| --- | --- | --- |
| 400 | 333 ± 130 | 44 |
| 600 | 514 ± 105 | 68 |
| 800 | 756 ± 108 | 68 |
| 1000 | 989 ± 104 | 64 |
| 1200 | 1134 ± 87 | 96 |
| 1600 | 1558 ± 106 | 44 |
| 2000 | 1959 ± 107 | 44 |
| 2400 | 2375 ± 108 | 44 |
| 2800 | 2868 ± 108 | 44 |
| 3000+ | 3285 ± 126 | 44 |

± is the 95% margin of error. Games between two levels count for both. From 400 to 2800 every level is within its margin. The top of the slider is the strongest setting and plays clearly above 3000, which is why the app shows it as "3000+".

Before calibration the slider was far too strong in the middle: 1600 measured about 2284 and 2000 about 2970.

## What these numbers do not mean

- They are on **Stockfish's engine scale**, not FIDE, chess.com or lichess ratings. The two can differ by hundreds of points, especially at the low end.
- **Below 1320 they are extrapolated.** Stockfish has no weaker setting, so those levels are linked to it through each other and the two simple players.
- The strongest reference opponents ran on a limited node budget and may play below their nominal rating, which would make Tabiya's top levels look a little too high.
- Search depth limits Tabiya, but a move is also capped at 6 seconds, so a slow phone can weaken the highest levels.

## Repeating it

Needs `npm install`. Finished games are kept in `calibration-games.jsonl`, so an interrupted run resumes.

```powershell
node scripts/calibrate.mjs --fit-only
node scripts/calibrate.mjs --set mine --games 12 --parallel 4 --concurrency 8
```

The file also holds earlier sets: `before` (the original slider), `after` and `final` (intermediate settings). Only `v2` matches the shipped ones. After changing `KNOTS` in `js/tabiya.js`, use a new set name.
