# Xerath lvl 13, Arcane Comet + Luden's/Shadowflame/Rabadon: E, W (center), Q, R (all shots)

- **Champion:** Xerath lvl 13, ranks Q5 W4 E2 R2
- **Items:** Sorcerer's Shoes, Luden's Echo, Shadowflame, Rabadon's Deathcap
- **Runes:** Arcane Comet, Manaflow Band, Transcendence, Scorch, Adaptive Force, Adaptive Force, Health Scaling
- **Mode:** naive burst, combo "E W Q R"
- **Game data** 17.1.8460050+branch.main.content.beta
- **Movement** approach, distance 1000 → 1000, walked 0 units
- **Counted damage** all combo targets
- **Target:** 4500 HP, 90 armor, 65 MR
- **Stats at the end** hp 1865.7, mana 1240.9, ad 87.9, ap 465.4, attackSpeed 0.751, basicAbilityHaste 20, ultimateAbilityHaste 20, magicPenFlat 27

## Summary

| Total damage | Duration | DPS | Target HP left | Killed at | Mana spent / start |
|---|---|---|---|---|---|
| **3552.5** | 5.041 s | 704.8 | 947.5 / 4500 | — | 395 / 1241 |

## Damage by source

| Source | Direct damage | Share | Lost without it |
|---|---|---|---|
| R Rite of the Arcane | 1905.7 | 53.6% |  |
| W Eye of Destruction | 552.7 | 15.6% |  |
| Q Arcanopulse | 470.2 | 13.2% |  |
| E Shocking Orb | 224.2 | 6.3% |  |
| Luden's Echo | 142.4 | 4% | 20.6% (730.4 damage) |
| Arcane Comet | 142.4 | 4% | 4% (142.4 damage) |
| Shadowflame | 90.2 | 2.5% | 26.3% (932.8 damage) |
| Scorch | 24.7 | 0.7% | 0.7% (24.7 damage) |
| Rabadon's Deathcap | 0 | 0% | 28.6% (1016.3 damage) |
| Sorcerer's Shoes | 0 | 0% | 8% (284.2 damage) |
| Adaptive Force | 0 | 0% | 1.3% (46.7 damage) |
| Manaflow Band | 0 | 0% | 0% (0 damage) |
| Transcendence | 0 | 0% | 0% (0 damage) |
| Health Scaling | 0 | 0% | 0% (0 damage) |

*Direct:* damage dealt by the source itself (its own hits, procs and amplifiers). *Lost without it:* the same fight without the item or rune, stats included: the share of DPS (sustained) or of total damage (burst, custom) that goes away.

## Timeline

| t (s) | Event | Type | Raw | Damage | Target HP |
|---|---|---|---|---|---|
| 0.000 | E Shocking Orb | | | | |
| 0.250 | E Shocking Orb cast | | | | |
| 0.250 | W Eye of Destruction | | | | |
| 0.500 | W Eye of Destruction cast | | | | |
| 0.500 | Q Arcanopulse (charge 0.536 s) | | | | |
| 0.500 | Q charge started | | | | |
| 0.964 | E Shocking Orb | magic | 309.4 | **224.2** | 4275.8 |
| 0.964 | Luden's Echo: Echo | magic | 98.3 | **71.2** | 4204.6 |
| 0.964 | Arcane Comet | | | | |
| 0.964 | Scorch | | | | |
| 1.000 | Health regen | | | | |
| 1.000 | W Eye of Destruction (center) | magic | 762.7 | **552.7** | 3651.9 |
| 1.041 | Q Arcanopulse cast | | | | |
| 1.164 | Luden's Echo: Echo (repeats) | magic | 19.7 | **14.2** | 3637.7 |
| 1.364 | Luden's Echo: Echo (repeats) | magic | 19.7 | **14.2** | 3623.4 |
| 1.541 | Q Arcanopulse | magic | 648.9 | **470.2** | 3153.2 |
| 1.541 | R Rite of the Arcane (5 shots) | | | | |
| 1.541 | R Rite of the Arcane cast | | | | |
| 1.564 | Luden's Echo: Echo (repeats) | magic | 19.7 | **14.2** | 3139 |
| 1.764 | Luden's Echo: Echo (repeats) | magic | 19.7 | **14.2** | 3124.7 |
| 1.789 | Arcane Comet | magic | 196.5 | **142.4** | 2982.3 |
| 1.964 | Luden's Echo: Echo (repeats) | magic | 19.7 | **14.2** | 2968.1 |
| 1.964 | Scorch | magic | 34.1 | **24.7** | 2943.4 |
| 2.041 | Health regen | | | | |
| 2.041 | R shot 1 fired | | | | |
| 2.641 | R shot 2 fired | | | | |
| 2.641 | R shot 1 | magic | 429.4 | **311.2** | 2632.2 |
| 3.241 | Health regen | | | | |
| 3.241 | R shot 3 fired | | | | |
| 3.241 | R shot 2 (+1 stacks) | magic | 477.7 | **346.2** | 2286 |
| 3.841 | R shot 4 fired | | | | |
| 3.841 | R shot 3 (+2 stacks) | magic | 526 | **381.1** | 1904.9 |
| 4.441 | Health regen | | | | |
| 4.441 | R shot 5 fired | | | | |
| 4.441 | R shot 4 (+3 stacks) | magic | 574.2 | **416.1** | 1488.8 |
| 5.041 | R shot 5 (+4 stacks) | magic | 622.5 | **541.3** | 947.5 |
| 5.041 | Health regen | | | | |

## Notes

- Not modeled: Q charge range uses a linear approximation (wiki: steps every 0.25 s after a random 0–0.25 s delay)
