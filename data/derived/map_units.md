# Map units — base stats (from the game files)

Base values from `CharacterRecord` (level 1 / before time scaling). Scaling with time/level lives in scripts and `sr_classic_*.json` (e.g. `MinionUpgradeStats`).
Columns: live → PBE where they differ.

⚠️ **Jungle monsters: the `CharacterRecord` values are NOT what is in the game.** Camps get HP, gold and XP from map scripts and camp-level scaling. Example: the `sru_blue` file has 3750 HP / 200 g / 400 XP, while the wiki and the 26.1 notes give Blue Sentinel 2300 HP / 90 g / 95 XP. Use `mechanics/jungle_pets_objectives.md` for camp numbers, and this table for combat stats (AS, MS, types) and minions.
Some units are leftovers from removed systems (e.g. `sru_atakhan` — Atakhan removed in 26.1) or props / event units.

| unit | HP | AD | armor | MR | AS | MS | gold | XP |
|---|---|---|---|---|---|---|---|---|
| sru_antlermouse | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_atakhan | 8000 | 100 | 90 | 75 | 1 | 350 |  | 150 |
| sru_atakhan_crown |  | 0 | 0 |  |  | 0 | 0 | 0 |
| sru_baron | 16300 | 175 | 34 | 32 | 0.625 | 300 | 100 | 0 |
| sru_baronspawn | 8800 | 460 | 120 | 70 |  | 0 | 0 | 0 |
| sru_bird |  | 460 | 120 | 70 |  | 0 | 0 | 0 |
| sru_blue | 3750 | 72 | 42 | 42 | 0.493 | 275 | 200 | 400 |
| sru_bluemini | 1 | 12 | 0 | 10 | 0.625 | 330 | 20 | 1 |
| sru_bluemini2 | 1 | 12 | 0 | 10 | 0.625 | 330 | 20 | 1 |
| sru_camprespawnmarker | 1000 |  | 30 | 30 |  | 0 | 0 | 0 |
| sru_chaosminionmelee | 430 | 11 | 0 |  | 1.25 | 350 | 20 | 62 |
| sru_chaosminionranged | 275 | 19.5 | 0 |  | 0.667 | 350 | 14 | 31 |
| sru_chaosminionsiege | 725 | 40 | 0 |  | 1 | 325 | 39 | 96 |
| sru_chaosminionsuper | 1162.5 | 350 | 100 | 16 | 0.694 | 325 | 150 | 0 |
| sru_crab | 1550 | 35 | 42 | 42 | 0.638 | 255 | 55 | 100 |
| sru_crabward | 1 | 35 | 0 |  |  | 755 | 0 | 0 |
| sru_dragon | 3625 | 100 | 34 | 32 | 0.5 | 330 | 100 | 160 |
| sru_dragon_air | 3625 | 35 | 34 | 32 | 1 | 330 | 75 | 160 |
| sru_dragon_chemtech | 3625 | 47 | 34 | 32 | 0.5 | 330 | 75 | 160 |
| sru_dragon_earth | 4200 | 105 | 34 | 32 | 0.25 | 330 | 75 | 160 |
| sru_dragon_elder | 13000 | 75 | 34 | 32 | 0.5 | 330 | 100 | 0 |
| sru_dragon_fire | 3625 | 70 | 34 | 32 | 0.5 | 330 | 75 | 160 |
| sru_dragon_hextech | 3625 | 47 | 34 | 32 | 0.75 | 330 | 75 | 160 |
| sru_dragon_prop |  |  |  |  |  |  | 100 |  |
| sru_dragon_ruined | 2650 | 100 | 21 | 30 | 0.5 | 330 |  | 0 |
| sru_dragon_water | 3625 | 70 | 34 | 32 | 0.5 | 330 | 75 | 160 |
| sru_duck | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_duckie | 1000 | 8 | 6 |  |  | 0 | 4 | 10 |
| sru_es_bannerplatform_chaos | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_es_bannerplatform_order | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_es_bannerwall_chaos | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_es_bannerwall_order | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_gromp | 2600 | 84 | -10 |  | 0.425 | 330 | 110 | 350 |
| sru_gromp_prop | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_horde | 375 | 12 | 34 | 32 | 1 | 350 | 30 | 65 |
| sru_horde_mini | 180 | 1.8 | 0 |  | 2 | 420 | 1 | 0 |
| sru_jungle_companions | 1500 | 35 | 20 | 20 | 0.625 | 330 | 65 | 65 |
| sru_krug | 1650 | 60 | 0 |  | 0.613 | 250 | 33 | 100 |
| sru_krugmini | 750 | 30 | 20 | 20 | 0.613 | 400 | 22 | 50 |
| sru_krugminimini | 60 | 13 | 20 | 20 | 0.613 | 400 | 14 | 16 |
| sru_lizard | 435 | 54.5 | 15 | 30 | 0.658 | 345 |  |  |
| sru_murkwolf | 1600 | 30 | 42 | 42 | 0.625 | 525 | 55 | 50 |
| sru_murkwolfmini | 800 | 18 | 20 | 20 | 0.625 | 525 | 22 | 60 |
| sru_orderminionmelee | 440 | 13 | 0 |  | 1.25 | 325 | 18.6 | 57.6 |
| sru_orderminionranged | 275 | 19.5 | 0 |  | 0.667 | 350 |  | 31 |
| sru_orderminionsiege | 750 | 36 | 0 |  | 1 | 350 | 60 | 75 |
| sru_orderminionsuper | 1162.5 | 350 | 100 | 16 | 0.694 | 325 | 150 | 0 |
| sru_plant_demon | 1 | 0 | 0 |  |  | 0 | 0 | 0 |
| sru_plant_health | 1 | 0 | 0 |  |  | 0 | 0 | 0 |
| sru_plant_satchel | 1 | 0 | 0 |  |  | 0 | 0 | 0 |
| sru_plant_vision | 1 | 0 | 0 |  |  | 0 | 0 | 0 |
| sru_plantrespawnmarker | 1000 |  | 30 | 30 |  | 0 | 0 | 0 |
| sru_porosprite | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_porowl | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_razorbeak | 1600 | 36 | 42 | 42 | 0.667 | 450 | 33 | 120 |
| sru_razorbeakmini | 500 | 7 | 20 | 20 | 1 | 525 | 8 | 10 |
| sru_red | 2300 | 66 | 42 | 42 | 0.493 | 275 | 90 | 95 |
| sru_redmini | 1 | 12 | 0 | 10 | 0.625 | 330 | 15 | 1 |
| sru_riftherald | 6000 | 130 | 34 | 32 | 0.4 | 325 |  | 600 |
| sru_riftherald_mercenary | 2500 | 48 | 34 | 32 | 0.5 | 425 |  | 200 |
| sru_riftherald_relic |  | 21 | 2 |  |  | 350 | 0 | 0 |
| sru_snail | 1000 | 8 | 6 |  |  | 0 | 4 | 10 |
| sru_snowdown_gingerbread |  |  |  |  |  |  |  |  |
| sru_spiritwolf | 95 | 0 | 0 |  |  | 500 | 5 | 0 |
| sru_stag | 435 | 54.5 | 15 | 30 |  | 345 |  |  |
| sru_storekeepernorth | 5 |  | 0 |  |  |  | 1 | 0 |
| sru_storekeepersouth |  |  |  |  |  |  |  |  |
| sru_train | 1 | 0 | 0 |  |  | 0 | 0 | 0 |
