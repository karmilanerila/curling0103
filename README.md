# Button & Broom — Championship Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/karmilanerila/curling0103/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/karmilanerila/curling0103/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete, original curling match in the browser: three ends, six stones
per team per end, hammer advantage, and a North AI skip that practises
candidate draws, guards, takeouts and freezes in simulation before calling
its shot.

## Play

- **Aim** with the mouse (the skip's broom), fine-aim with arrows/wheel.
- **Curl**: A/D or the on-screen buttons set spin; the stone bends hardest
  as it slows.
- **Throw**: hold SPACE or press to charge weight, release to deliver.
  Shot calls (Draw / Guard / Takeout / Peel) set aim and a gold weight tick.
- **Sweep**: hold while your stone slides to cut friction and straighten
  the curl. Stamina drains, so time it late.
- **Rules**: hog-line and back/side-line removals, standard closest-stone
  scoring, hammer passes to the team that did not score, extra end if tied.
- H for help, M for sound, R to restart. Three AI difficulties.

Sound is synthesised with WebAudio; there are no assets and no network use.

## Run

```sh
node serve.ts          # then open the printed local address
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```
