# Xerath lvl 11: E, W (center), Q, R (all shots)

- **Champion:** Xerath lvl 11, ranks Q5 W3 E1 R2
- **Items:** Sorcerer's Shoes, Shadowflame, Rabadon's Deathcap
- **Runes:** Adaptive Force, Adaptive Force, Health Scaling
- **Mode:** naive burst, combo "E W Q R"
- **Game data** 17.1.8460050+branch.main.content.beta
- **Movement** approach, distance 1000 → 1000, walked 0 units
- **Counted damage** all combo targets
- **Target:** 3500 HP, 80 armor, 60 MR
- **Stats at the end** hp 1615.2, mana 593.1, ad 81.3, ap 335.4, attackSpeed 0.733, magicPenFlat 27

## Summary

| Total damage | Duration | DPS | Target HP left | Killed at | Mana spent / start |
|---|---|---|---|---|---|
| **2779.1** | 5.041 s | 551.3 | 720.9 / 3500 | — | 380 / 593 |

## Damage by source

| Source | Direct damage | Share | Lost without it |
|---|---|---|---|
| R Rite of the Arcane | 1708.5 | 61.5% |  |
| W Eye of Destruction | 423.7 | 15.2% |  |
| Q Arcanopulse | 399.9 | 14.4% |  |
| E Shocking Orb | 166.1 | 6% |  |
| Shadowflame | 80.9 | 2.9% | 30.8% (855.2 damage) |
| Rabadon's Deathcap | 0 | 0% | 32% (889.2 damage) |
| Sorcerer's Shoes | 0 | 0% | 8.3% (230 damage) |
| Adaptive Force | 0 | 0% | 1.7% (46.7 damage) |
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
| 0.964 | E Shocking Orb | magic | 220.9 | **166.1** | 3333.9 |
| 1.000 | Health regen | | | | |
| 1.000 | W Eye of Destruction (center) | magic | 563.5 | **423.7** | 2910.2 |
| 1.041 | Q Arcanopulse cast | | | | |
| 1.541 | Q Arcanopulse | magic | 531.9 | **399.9** | 2510.3 |
| 1.541 | R Rite of the Arcane (5 shots) | | | | |
| 1.541 | R Rite of the Arcane cast | | | | |
| 2.041 | Health regen | | | | |
| 2.041 | R shot 1 fired | | | | |
| 2.641 | R shot 2 fired | | | | |
| 2.641 | R shot 1 | magic | 370.9 | **278.9** | 2231.4 |
| 3.241 | Health regen | | | | |
| 3.241 | R shot 3 fired | | | | |
| 3.241 | R shot 2 (+1 stacks) | magic | 412.7 | **310.3** | 1921.1 |
| 3.841 | R shot 4 fired | | | | |
| 3.841 | R shot 3 (+2 stacks) | magic | 454.5 | **341.7** | 1579.4 |
| 4.441 | Health regen | | | | |
| 4.441 | R shot 5 fired | | | | |
| 4.441 | R shot 4 (+3 stacks) | magic | 496.2 | **373.1** | 1206.3 |
| 5.041 | R shot 5 (+4 stacks) | magic | 538 | **485.4** | 720.9 |
| 5.041 | Health regen | | | | |

## Notes

- Not modeled: Q charge range uses a linear approximation (wiki: steps every 0.25 s after a random 0–0.25 s delay)
