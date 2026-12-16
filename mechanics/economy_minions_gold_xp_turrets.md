# Summoner's Rift Economy Reference: Minions, XP, Gold, Turrets, Role Quests

- **Target patch:** live **26.24**, released 2026-12-08. Riot numbers 2026 patches 26.x ("Season 2026"), so "16.24" in the request is assumed to mean 26.24.
- **Compiled:** 2026-12-09.
- **Method:**
  - Primary source: League of Legends Wiki (wiki.leagueoflegends.com/en-us).
  - Cross-checked against official patch notes 26.1–26.24. Every patch from 26.2 to 26.24 was scanned for SR system and economy changes; the changes found are listed in section 7.
  - The 26.24 notes contain **no** economy or system changes, so values reflect the state after 26.19.
- **Legend:**
  - **[W]** wiki value
  - **[PN x]** official patch notes, patch x
  - **[D]** derived or computed by me from the sources
  - **[?]** unverified, conflicting or possibly stale; see the note

---

## 1. Minions

### 1.1 Wave timing and composition [W Minion page; PN 26.1]

| Item | Value |
|---|---|
| First wave spawn | **0:30**. It was 1:05 before 26.1. |
| Spawn gap inside a wave | 0.792 s between minions |
| Wave interval, 0:30 to 14:00 | **30 s** (0:30, 1:00, … 13:30) |
| Wave interval, 14:00 to 30:00 | **25 s** (13:30 → 14:00 → 14:25 → 14:50 …) |
| Wave interval, from 30:00 | **20 s** (29:25 → 29:50 → 30:10 …) |
| Melee minions per wave | 3. From 14:00, a wave that contains a siege minion has 2 melee. |
| Caster minions per wave | 3. From 30:00, 2. |
| First siege (cannon) wave | **Wave 3, at 1:30**. It was wave 4 before 26.1. |
| Siege cadence | Every 3rd wave until 14:00 (… 12:00, 13:30). Every 2nd wave from 14:00 (14:25, 15:15, …). Every wave from 25:00. |
| Super minions | When an inhibitor is down, its lane gets 1 super minion **replacing** the siege minion. All 3 inhibitors down gives 2 supers per wave in every lane. No siege minion spawns in a wave that has supers. Supers usually stop about 2 waves before the inhibitor respawns. |
| Minion level (for comeback/push math) | Average champion level, rounded down |
| Upgrades | 1st upgrade at 0:30, then every **90 s**. Upgrade index `n(t) = 1 + floor((t − 30) / 90)`, t in seconds [D]. The first cannon at 1:30 is therefore n = 1. |

Sidelane speed boost [W], until 14:00:
- From wave 2, top and bot waves get +111 bonus movement speed, minus 4.5 for each later wave.
- The boost lasts 25 s in stages of 7/7/7/4 s and loses 15 MS at the end of each stage.

Base movement speed [W]:
- 350 / 375 / 400 / 425 / 450, by game-minute brackets. It was 325 → 450 before 26.1.
- [?] The minute thresholds for each step are not stated on the wiki.

Damage modifiers [W]:
- All minions deal 60% damage to champions and structures. This was 55% before 26.1.
- Siege minions deal 84% vs turrets.
- Mid-lane siege minions get +30% attack speed while attacking turrets.
- Super minions deal 12.5% to non-turret structures.
- Minion Slayer, on-hit bonus vs lane minions, as % of current HP (26.9): melee 2%, caster 3.5%, siege 5%.

Minion pushing [W]:
- Starts at 3:30.
- Bonus damage = (5% + 5% × lane turret advantage) × level advantage, up to a maximum of 60%.
- Damage-reduction term = 1 + turret advantage × level advantage. Level advantage is capped at 3.

### 1.2 Stats and per-upgrade scaling (n = upgrade index) [W raw infobox; PN 26.1/26.9]

| Stat | Melee | Caster | Siege (cannon) | Super |
|---|---|---|---|---|
| Health | 430 + 35·n, cap **1550** (n = 32, ≈47:00) | 275 + 9·n, cap **600** | 750 + 85·n, cap **5850** | 1500 + 100·n, cap **7500** |
| Health at n = 1 | 465 | 284 | 835 | 1600 |
| Attack damage | 11 for n ≤ 5, then +3 per upgrade, cap **80** | 19.5 + 1.5·n for n ≤ 5, then +4 per upgrade, cap **125** [?] | 36 + 1.5·n; +4 per upgrade from upgrade/wave 15; cap **126** [?] | 180 + 5·n, cap **480** [?] |
| Armor | 0 for n ≤ 5, then quadratic growth `0.085·(n−6)/2·(n−5)`, cap **20** [?] | 0 | 0 | 100 |
| Magic resist | 0 | 0 | 0 | −30 |
| Attack speed | 1.25 | 0.667 | 1.00 | 0.85 |
| Attack range | 110 | 550 | 300 | 170 |
| HP regen | 0 | 0 | 0 | 67.5 per 5 s for n ≤ 8, then +0.775 per upgrade [W, marked "estimated"] |
| Other | none | none | Turret shots deal 14% / 11% / 8% of its max HP, by turret type | Turret shots deal 7% of its max HP. Aura: nearby non-super minions get +35 armor / +35 MR. |

[?] Notes on the AD and armor values:
- **Caster AD after n = 5:** the infobox says +4, but the V25.S1.1 note says +4.5. The cap is 125 in both.
- **Siege AD:** PN 26.1 lists the base as "39 (+1.5 per 90s)". The wiki infobox gives 36 + 1.5·n, which is 37.5 at n = 1. The 1.5-point gap is unresolved.
- **Super AD:** the base of 180 comes from PN 26.1. The wiki infobox still shows a base of 210 in one place, and its displayed range is 185–480.
- **Melee armor:** the formula is copied from the wiki raw infobox and not independently verified.

Sample values (derived from the formulas above) [D]:

| t (n) | Melee HP / AD | Caster HP / AD | Siege HP / AD | Super HP / AD |
|---|---|---|---|---|
| 0:30 (1) | 465 / 11 | 284 / 21 | 835 / 37.5 | 1600 / 185 |
| 14:00 (10) | 780 / 26 | 365 / 47 | 1600 / 51 | 2500 / 230 |
| 29:00 (20) | 1130 / 56 | 455 / 87 | 2450 / 81 | 3500 / 280 |

### 1.3 Gold and XP per minion [W; PN 26.1]

| Minion | Gold (last hitter only) | Base XP | XP each, 2 sharing | 3 sharing | 4 sharing | 5 sharing |
|---|---|---|---|---|---|---|
| Melee | **20** flat, no growth on SR (was 21) | **62** (was 65) | 40.3 | 26.85 | 20.15 | 16.12 |
| Caster | **14** flat, no growth | **31** (was 32) | 20.15 | 13.42 | 10.08 | 8.06 |
| Siege | **50 + 1 per upgrade**, i.e. `50 + floor((t − 30)/90)`; no cap listed [?] | **75** (was 100) | 48.75 | 32.48 | 24.38 | 19.50 |
| Super | Same formula as siege | **75** (was 100) | 48.75 | 32.48 | 24.38 | 19.50 |

- The siege gold formula is derived from the wiki CS table: 59 at 14:00, 66 at 25:00, 69 at 30:00. The cap of 90 was removed in 26.1.
- Every minion counts as 1 CS.

**XP sharing** [W Experience (champion); PN 26.1]:
- Each champion gets: 100% solo, 65% each with 2, 43.3% with 3, 32.5% with 4, 26% with 5, 21.7% with 6.
- The total shared pool is about 130%.
- XP range is **1500 units** from the minion's death location. All eligible enemy champions in range share; the last hit is not required.

**Gold vs. XP**:
- Gold goes only to the champion that last-hits. A minion killed by minions or turrets gives no gold.
- Support exception: a Shared Riches execute gives the support the item's gold, and the nearest allied champion receives the kill gold (section 3.6).

**Wave totals** [D]:

| Wave type | Gold | XP |
|---|---|---|
| Standard wave (3 melee + 3 caster) | 102 | 279 |
| Cannon wave | 102 + siege gold | 354 |
| Cannon wave after 14:00 (2 melee + 3 caster + siege) | 82 + siege gold | 292 |
| After 30:00 (2 melee + 2 caster + siege) | 68 + siege gold | — |

The wiki lists average gold per CS as 18.7 (0:30), 19.16 (14:00), 20.25 (15:00), 24.66 (25:00) and 27.4 (30:00).

**Minion comeback XP** [W]:
- Applies only after enemy minions reach level 6.
- A champion more than 1 integer level below the minion gets +20%. The bonus scales to +40% over the second level of deficit, then +40% per further level, up to +240% at 6 levels.
- [?] The wiki's own formula text gives a maximum of 200%, so the page contradicts itself.

**Farming penalties for jungle-item holders** [W]:
- Minion XP is reduced by 70%, falling to 0% by minutes. The reduction pauses while the champion is more than 1.5 levels behind and is removed at 20:00.
- "Monster Hunter": minion XP is reduced by 50% if minion gold exceeds 40% of monster gold. Removed at 14:00.

**Role-quest farming penalties** are in section 5.

---

## 2. Experience

### 2.1 XP required per level, Summoner's Rift [W Experience (champion)]

- Formula: XP to go from level L−1 to L is `180 + 100·(L − 1)` for L ≥ 2, i.e. 280, 380, …, 1880 [D, matches the table].
- Levels 19 and 20 exist only with the completed Top role quest.

| Level | XP for this level | Cumulative | Solo waves* | Shared waves* |
|---|---|---|---|---|
| 1 | 0 | 0 | 0 | 0 |
| 2 | 280 | 280 | 2 | 2 |
| 3 | 380 | 660 | 3 | 4 |
| 4 | 480 | 1140 | 4 | 6 |
| 5 | 580 | 1720 | 6 | 9 |
| 6 | 680 | 2400 | 9 | 13 |
| 7 | 780 | 3180 | 11 | 16 |
| 8 | 880 | 4060 | 14 | 21 |
| 9 | 980 | 5040 | 18 | 26 |
| 10 | 1080 | 6120 | 21 | 31 |
| 11 | 1180 | 7300 | 25 | 37 |
| 12 | 1280 | 8580 | 30 | 43 |
| 13 | 1380 | 9960 | 34 | 49 |
| 14 | 1480 | 11440 | 39 | 55 |
| 15 | 1580 | 13020 | 45 | 62 |
| 16 | 1680 | 14700 | 49 | 69 |
| 17 | 1780 | 16480 | 54 | 76 |
| 18 | 1880 | 18360 | 60 | 84 |
| 19 (Top quest) | 1980 | 20340 | – | – |
| 20 (Top quest) | 2080 | 22420 | – | – |

\*Wiki wave counts: one lane only, no neutral XP. "Shared" means 2 champions in range at all times.

There is no passive XP on SR; nothing for it was found on the wiki.

### 2.2 Champion kill XP [W raw formula]

Base bounty by **victim** level:

| Victim level | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XP | 42 | 114 | 144 | 174 | 204 | 234 | 308 | 392 | 486 | 590 | 640 | 690 | 740 | 790 | 840 | 890 | 940 | 990 |

- Levels 11–18 are derived from "590, then +50 per level", which matches the wiki's stated range of 42–990 [D].
- [?] Values for victims at levels 19–20 are not documented.

Shared kill pool (more than one eligible champion):
- Total pool = solo bounty × **66.6%** (victim levels 1–6), × **82%** (levels 7–8), × **90%** (levels 9+).
- The pool is split equally among the eligible champions. The range is 27.97 at level 1 to 891 at level 18.

Who is eligible:
- The killer and assisters are always eligible, whatever their range or death state.
- Other allies are eligible within **1600** units, or if they died within the last 10 s.
- There is no separate assist XP value; assisters just share the pool.

Level-difference modifier, using decimal levels (d = |level difference|):
- For each full level of difference beyond the first, XP changes by **20%** per level.
- A killer above the victim gets less: `max(0.4, 1 − 0.2·floor(d − 1))` (60% maximum reduction).
- A killer below the victim gets more: `1 + 0.2·floor(d − 1)`.
- [?] The wiki states no cap on the bonus.

### 2.3 Catch-up and comeback XP

| Mechanic | Rule |
|---|---|
| Minion comeback | See 1.3 (+20% / +40% / … per level below the minion, after minion level 6) |
| Jungle-item catch-up | If more than 1.1 levels below the average champion level when killing a large monster: +50 XP per integer level of deficit [W] |
| Epic monster comeback (Dragons, Elder) | Linear (was quadratic before 26.1), up to **2×** at a 4-level deficit. Applies to under-leveled champions on the losing team. [PN 26.1] |
| Baron comeback | Same system, added in 26.1. The notes say "+25% XP per level behind, capped at 2×". [PN 26.1] |
| Top role quest | +600 XP once, +11% XP from all sources, +80 XP per champion takedown (section 5) |
| Jungle role quest | +10 XP per jungle camp (section 5) |

---

## 3. Gold

### 3.1 Starting and passive gold [W Gold; PN 26.1]

| Item | Value |
|---|---|
| Starting gold | **500** |
| Passive gold | **20.4 gold per 10 s** (2.04/s), paid in 0.5 s ticks (1.02 per tick) |
| Passive gold start | **1:05**. It was 1:40 in 2025, and PN 26.1 says "Ambient Gold Start Time: 65 seconds". |

Passive gold earned by time t ≥ 65 s: `2.04 · (t − 65)` [D]. That is ≈ 1091 at 10:00 and ≈ 2315 at 20:00.

### 3.2 Champion kill gold [W Champion gold bounties; PN 26.1/26.3]

| Item | Value |
|---|---|
| Base kill bounty (victim level) | `300 + 10·max(0, L − 6)`: 300 for levels 1–6, 310 at 7, … 420 at 18 (since V25.09) |
| First Blood | **+100** to the killer, on top of the bounty (restored in 26.1) |
| Assist gold | 50% of the dispensed kill bounty, capped at 50% of the base bounty, split equally among assisters |
| Assist cap | 150 for victim levels 1–6, rising to 210 at level 18 |
| Early-game assist modifier | Assist gold is ×50% → 100% by game time. [?] Breakpoints are unpublished; 26.1 changed them without giving numbers. |
| Minimum kill bounty | **50** |
| Maximum gold from one kill | base + 700: 1000 at levels 1–6, 1120 at level 18. Any excess carries over to the next death ("extended bounty"). |
| Assist / kill credit window | 15 s after the last damage or effect on SR |

Theoretical maximum teamfight gold, from the wiki: 6650 as of V25.09.

### 3.3 Bounty system (replaced kill-streak tables in V14.21) [W; PN 26.1/26.3]

A champion's bounty = base + accrued bounty. It changes as follows:

| Event | Rate |
|---|---|
| Earn kill or assist gold | +1 bounty per **3** gold earned |
| Earn GV gold (minions, monsters, support item), neutral or positive state | +1 bounty per **20** gold |
| Earn GV gold, negative state | +1 bounty per **7** gold (26.3; was 5 in 26.1, 10 before) |
| Positive-state buffer | The first 100 bounty after entering a positive state does not count |
| Die (depreciation) | −1 bounty per **3.5** gold paid to the killer and assisters (26.3; was 2.5 in 26.1, 5 before), floored at a 50 bounty |
| Excluded | Gold from champion, item or rune effects never counts (for example Draven's passive, Loaded Dice) |
| Timing | Bounty changes apply only after 5 s out of champion combat |

**Shutdown:**
- Shutdown gold is the positive bounty above **base + 100**. It is displayed rounded to 50.
- On a shutdown kill, all Shutdown gold is removed instead of normal depreciation.
- Shutdown gold earned by a positive-state killer does not add to their own accrual.

**Shutdown devaluation:**
- From **6:00**, if the killer's team is not "convincingly winning", shutdown gold is cut by **30% / 60% / 90% / 100%** depending on team advantage.
- Team gold has the most weight, then XP, then objectives.
- [?] Exact thresholds are hidden by Riot.
- While objective bounties are active, the losing team's champion bounties and Shutdown gold are fully suppressed.

Historical kill-streak tiers, for reference only: before V14.21, +2 kills = 400 … +8 = 1000. Before V14.21, death-streak values were 267 → 100. **Both tables are obsolete.**

### 3.4 Objective bounties [W Objective bounties]

Activation:
- SR only, from **14:00**.
- Activates after a team has been below a hidden deficit threshold for 60 s.
- Deactivates when that team leads.
- After crossing back, bounties linger up to 30 s (scaled by the remaining deficit); one further claim is allowed and ends the linger.

| Objective | Base bounty |
|---|---|
| Baron Nashor | 300 |
| Dragon / Elder Dragon | 500 |
| Rift Herald | 500 |
| Inner turret | 400 |
| Nexus turret | 400 |
| Outer turret | 250 |

Amount and payout:
- Amount = base + **10% of the team gold deficit**, capped at **1000** per objective (V25.09).
- The bounty is split equally across the claiming team, regardless of range or death. A minion getting the kill also counts.

[?] Notes:
- The wiki page has no V26.x entries.
- Inhibitor turrets, voidgrubs and inhibitors are not listed.
- Atakhan was removed from SR in 26.1.

### 3.5 Minion and monster gold

- Minion gold is in 1.3.
- Epic monster rewards changed in 26.1 [PN 26.1 / W V26.01]:

| Monster | Gold | XP |
|---|---|---|
| Baron Nashor (spawns **20:00**) | 100 to the killer + 150 global | 650 global, 0 local |
| Elder Dragon | 150 global | 650 global, 0 local |
| Elemental Drake | 75 kill gold | 160–400 local, by level |
| Rift Herald | — | 240 flat, 2000 radius |
| Voidgrub | 30 local (was 20 local + 50 global) | 65, 2000 radius |

- Jungle-role bonus: +10 gold and +10 XP per large camp after completing the Jungle quest.
- [?] Small camp gold and XP were not compiled here; this document covers lanes and structures only.

### 3.6 Support item quest, World Atlas line [W item pages; PN 26.1/26.6/26.7/26.16/26.19]

| Item | Cost | Gold per 10 s | Shared Riches gold (minion execute / champion or structure hit) | Other |
|---|---|---|---|---|
| World Atlas | 400 | **3** | **18 / 18** (26.16; previously 15 and 22 melee / 20 ranged) | 0 HP, +50% base HP regen, +25% base mana regen (26.19) |
| Runic Compass | auto-upgrade | **5** | **21 / 21** (26.16) | +60 HP, +75% HP regen, +50% mana regen, Ward active with 3 charges |
| Bounty of Worlds | auto-upgrade | **5** | — | +200 HP, +75% HP and mana regen, 4 ward charges. Free upgrade into one of the 5 final items. |
| Bloodsong / Celestial Opposition / Dream Maker / Solstice Sleigh / Zaz'Zak's Realmspike | free | **9** (5 → 9 in 26.1) | — | — |

Shared Riches rules:
- Max 3 charges, 1 per 20 s. The first charge arrives at **1:05**.
- Requires an allied champion within 1050 units.
- A basic attack executes a minion left below **50%** max HP (melee minion) or **30%** (caster).
- The support gets the item gold; the nearest allied champion gets the minion's kill gold.
- Only one charge can be consumed per attack or ability.

Quest thresholds:
- World Atlas upgrades to Runic Compass after earning **400** gold through the item.
- Runic Compass upgrades to Bounty of Worlds after **800** gold through Shared Riches, per the Runic Compass page.
- [?] The Role Quests page says the support role quest needs **800 points**, with item gold converting 1:1 to points. It is unclear whether the 400 earned on World Atlas counts toward that 800 (800 total) or not (400 + 800 = 1200 total). Verify in game.

Penalties:
- The "excessive minion kill" gold penalty was softened in 26.6 and **completely disabled in 26.7**.
- The current penalty is the role-quest one in section 5: −33% outside bot lane until level 5.

Other economy items, for reference [W Gold]:
- Only one economy item can be equipped at a time.
- Most items sell for 70% of cost; potions, Doran's items, Dark Seal, Cull, Control Ward, elixirs and Guardian Angel sell for 40%.

---

## 4. Structures

### 4.1 Turret stats per tier, SR (since 26.1) [W Turret raw; PN 26.1]

| Stat | Outer (T1) | Inner (T2) | Inhibitor (T3) | Nexus (T4) |
|---|---|---|---|---|
| Health | **9000** (was 5000) | **5000** (was 4000) | **4750** (was 3500) | **3500** (was 3000) |
| Armor / MR | 60 / 60, decaying from 11:00 (see below) | 60 / 60 (no more +15 at 16–30 min) | 60 / 60 | 60 / 60 |
| Attack damage | 182, +12 at 0:30 and every minute after, cap **350** at 13:30 | 187, +16 at 3:00 and every minute after, cap **427** at 17:00 | Same as inner | 165, +16 at 3:00 and every minute after, cap **405** at 17:00 |
| Attack speed | 0.833 | 0.833 | 0.833 | 0.833 |
| Range | 750 | 750 | 750 | 750 |
| Plates | 5 | 5 | 5 | none [?] |
| Global gold (each team member) | **50** | **25** | **25** | **50** |
| Local gold for the kill | 0 (all local gold now comes from plates) | 0 | 0 | 0 |
| Regen | none | none | 3 HP/s, capped by band: below 30% → up to 30%, 30–75% → 75%, above 75% → 100% | 6 HP/s, bands 40 / 70 / 100% |
| Respawn | — | — | — | **3:00** after destruction, at **40%** HP (was 100%) |

Outer turret resist decay [?]:
- PN 26.1 quote: "Lose 15 armor/MR per minute starting at minute 11, capped at -60". That takes both from 60 to 0 at 15:00.
- The wiki Turret page instead says −10 armor / −15 MR per minute, capped at −40 / −60. This looks like a mix-up with the plate-gold decay (−10 g/min, cap −40).
- **Use the patch-note value.**

Turret counts: 6 outer, 6 inner, 6 inhibitor and 4 nexus turrets in total (2 nexus turrets per team).

### 4.2 Turret plating [W; PN 26.1/26.3]

| Item | Value |
|---|---|
| Plates per turret | 5 on outer, inner and inhibitor turrets |
| Plate claim thresholds | At **10 / 25 / 45 / 70 / 100% missing HP**. The 5th plate is paid when the turret dies. Before 26.1: 20/40/60/80/100%. |
| Outer plate HP breakpoints [D] | 8100 / 6750 / 4950 / 2700 / 0 |
| Gold per plate | **120 local** (was 125) |
| Outer plate gold decay | −10 g per minute from **11:00**, capped at −40. Plate value is 120 before 11:00 and **80 from 15:00** [PN 26.1]. Outer-turret total plate gold therefore ranges from 600 down to 400. [?] The wiki does not mention this decay. |
| Inner / inhibitor plate gold | 600 per turret (5 × 120). No decay is listed. |
| Plates fall off? | **No.** Plates are permanent; before 26.1 they fell at 14:00. Plating also now exists from game start. |
| Local split | Shared equally among allied champions alive within **1200** range when the plate breaks. The killer and anyone who assisted within the last 10 s always get a share. |
| Bulwark (on plate break) | +30 to +50 armor and MR per stack, scaling with nearby enemy champions within 850 (26.3; was 20–100). Each stack lasts 20 s; up to 4 stacks, 120–200 total. The wiki says the durations overlap rather than refresh. |
| Removed in 26.1 | Per-plate armor and MR scaling, and the 17% damage reduction against minions and ranged champions |

**Full-lane values (one team member's view of a solo push)** [D]:

| Turret | Value |
|---|---|
| Outer before 11:00 | 600 local + 50 global, plus first-turret bonus if applicable |
| Outer from 15:00 | 400 local + 50 global |
| Inner | 600 local + 25 global |
| Inhibitor turret | 600 local + 25 global |

### 4.3 Turret mechanics [W; PN 26.1/25.S1.1]

| Mechanic | Value |
|---|---|
| First turret bonus | **+300 gold**, shared among nearby players (restored in 26.1) |
| Warming Up (vs champions) | Each consecutive shot on a champion gives +50% damage, up to **+150%** (250% total). The bonus resets 5 s after the last hit on a champion, not on target switch. These are V25.S1.1 values; before that it was +40% up to +120% with a 3 s reset. |
| Armor penetration | 30% [W] |
| Damage from melee champions | Turrets take **+20%** damage from melee champions (26.1). |
| Crystalline Overgrowth | Starts at **1:30**. Champion attacks on the turret deal true damage of 2–3.3% max HP at level 1, up to 8.8–18.9% at level 18. Stays at minimum for 60 s, scales linearly over 240 s, then stays at maximum. It is not consumed under backdoor protection. [?] One wiki section says 1:40. |
| Backdoor (Reinforced Armor) | 80% damage reduction, including true damage, when no enemy minions or summoned Herald are nearby. Reactivates 3 s after the trigger leaves. |
| Damage vs minions | Siege minions take 14% / 11% / 8% of max HP per shot by turret type; super minions take 7%. [?] Melee and caster values are only documented historically (V6.22: melee 45%, caster 70% of max HP per shot); not verified for 2026. |
| Fortification | [?] **Not found in the 2026 SR data.** History: 85% → 50% damage reduction (V25.S1.1); removed from top and mid outer turrets in V25.05; lasted until 5:00. The wiki now redirects "Fortification" to the Turret page and lists it only for ARAM. No 26.x note mentions it. Assume it is absent and verify in game. |
| Lane Swap Detector | Removed in 26.1 |
| Turret XP | Turrets grant no XP |
| Kill/assist window for turret local gold | 10 s |

### 4.4 Inhibitor and Nexus [W]

| Item | Inhibitor | Nexus |
|---|---|---|
| Health | 4000 | 5500 |
| Armor / MR | 20 / 0 | 20 / 0 (armor 0 → 20 in 2025) |
| Regen | 15 HP/s | 20 HP/s |
| Respawn | **5:00**, announced 15 s early | — |
| Gold | 50 to the last hitter only | 50 to the last hitter |
| Effect when destroyed | Super minions in that lane (section 1.1) | Game ends |

[?] Neither the inhibitor nor the nexus page has any V25/V26 patch history, so the values above may predate the 26.1 structure rework. No 26.x patch note changes them.

---

## 5. Role quests (new in 26.1)

Assignment:
- Each player gets the quest for their **assigned position** from champion select; swapping roles swaps the quest.
- SR queues with positions only, including custom games.
- The quest-slot item uses the `V` key.
- Ally completions are announced in team chat.

Shared rules for the Top, Mid and Bot quests (26.9 values):
- Passive points from **1:05**: 1 point per 3 s anywhere (0.333/s), or **7.5 per 5 s (1.5/s)** while in the quest lane. "In lane" means anywhere in the lane outside your base.
- Passive gain is disabled for 12 s after a recall.
- Off-lane penalty: minion, turret and plate points earned outside the quest lane give only 25–100% of the value. The penalty starts at −75% and falls linearly to 0% as quest progress rises.
- Roaming allowance: every 2 minutes spent in lane banks 1 minute of roaming without penalty.

| Role | Points needed | Point sources | Rewards on completion | Penalties |
|---|---|---|---|---|
| **Top** | **1200** | Champion takedown 15; minion 2 (in lane); turret 50; plate 40; epic monster 30; passive as above | Unleashed Teleport in the quest slot (390 s cooldown, 26.19). If the Teleport summoner spell is equipped, it is empowered: a 35% max-HP shield for 10 s after the channel, and −30 s cooldown on Unleashed Teleport. Also: +600 XP, **+11% XP from all sources** (26.9), +80 XP per champion takedown, **level cap 20** | [?] PN 26.1: −25% minion gold/XP outside top lane until level 3. This is not listed on the current wiki page. |
| **Jungle** | **35** treats | 1 point per treat fed to the jungle pet | Primal Smite (600/1000/1400 per PN 26.1); +10 gold and +10 XP per large camp; +4% MS in jungle and river (8% out of combat) | none listed |
| **Mid** | **1350** | Champion takedown **25**; damage to champions converts to points (3% of damage for melee, 1.5% for ranged); minion 2; turret 50; plate 40; epic 30; passive | +8% bonus AD and +8% bonus AP (26.11). Tier-2 boots auto-upgrade free to the exclusive Tier-3 boots (Gunmetal Greaves, Swiftmarch, Immortal Path, Crimson Lucidity, Chainlaced Crushers, Armored Advance, Spellslinger's Shoes). | −25% minion gold/XP outside mid until level 3 |
| **Bot** | **1350** | Champion takedown 15; minion **3**; turret 50; plate 40; epic 30; passive | **+300 gold** once; **+2 gold per minion kill**; **+40 gold per champion takedown** (26.9; was 50); boots move to the quest slot, freeing a 7th item slot | [?] PN 26.1: −25% outside bot until level 3. Not on the current wiki page. |
| **Support** | **800** | Gold earned through World Atlas and Runic Compass, 1:1 (Shared Riches 18 or 21 per charge; passive 3 or 5 per 10 s) | Runic Compass becomes Bounty of Worlds, which unlocks a free upgrade to a 9 g/10 s item. Control Wards are stored in the quest slot (up to 2), and Control Ward cost drops to **40 g**. | **−33% minion gold and XP (including support-item gold) outside bot lane until level 5** (26.16; was −25% until level 3) |

Passive-only completion times [D, 26.9 rates, always in lane]:
- Top: 1200 / 1.5 = 800 s after 1:05, completing at about **14:25**.
- Mid and Bot: 1350 / 1.5 = 900 s, completing at about **16:05**.

The quests replaced **Feats of Strength**, and the Tier-3 boots moved to the Mid quest. Atakhan was also removed from SR in 26.1.

---

## 6. Open questions and conflicts

1. **Outer turret resist decay:** PN 26.1 says −15 armor and MR per minute from 11:00, cap −60. The wiki says −10 armor / −15 MR, cap −40 / −60. This document uses the patch-note value.
2. **Outer plate gold decay (120 → 80, 11:00–15:00):** comes only from PN 26.1 ("Plate value reduces by 10g per minute at minute 11, capped at -40"). The wiki never mentions it, and no later note reverts it.
3. **Nexus turret plates:** PN 26.1 is internally inconsistent. The intro says "all turrets (except Nexus turrets)" have plates, but the Nexus section lists plates. The wiki shows none. Assumed none.
4. **Top and Bot off-lane minion penalty:** present in PN 26.1 (−25% until level 3), absent from the current wiki. The penalty may have been removed without a note, or the wiki may be missing it.
5. **Support quest total:** unclear whether it is 800 or 400 + 800 gold (section 3.6).
6. **Minion stats:** caster AD growth after upgrade 5 (+4 or +4.5), siege base AD (36 or 39), super base AD (180 or 210 shown), and the melee armor formula all have unresolved wiki/patch-note differences.
7. **Minion move-speed minute thresholds:** unknown.
8. **Assist-gold early-game modifier:** breakpoints unknown.
9. **Bounty and objective-bounty thresholds:** hidden by Riot.
10. **Fortification:** status in 2026 unverified, assumed absent.
11. **Turret damage vs melee and caster minions:** only pre-2026 values found.
12. **Inhibitor and Nexus:** pages carry no 2025/2026 history.
13. **Monster bounties:** epic values come from the 26.1 notes only. Later notes were scanned and showed no SR economy changes to them, apart from Baron and Grub combat tweaks.

---

## 7. Patch timeline for these systems (26.x)

| Patch | Change |
|---|---|
| 26.1 | Major rework: minions spawn at 0:30, 25 s and 20 s wave intervals, XP and gold changes, siege/super gold 50 + 1 per upgrade. Turret HP, resist, plate and local-gold rework; first turret +300. Passive gold at 1:05. First Blood +100. Bounty rates changed. Role quests added. Atakhan and Feats of Strength removed. Baron at 20:00. |
| 26.2 | No economy changes |
| 26.3 | Bounty rates 1:7 (negative-state accrual) and 1:3.5 (death depreciation). Bulwark 30–50. Control Wards start in the support quest slot. |
| 26.4, 26.5 | No economy changes |
| 26.6 | Support minion-kill gold penalty softened: 7 → 24 kills before 5:00, 4 → 6 per minute after |
| 26.7 | Support minion-kill gold penalty disabled |
| 26.8 | No economy changes |
| 26.9 | Melee minion HP 430 + 35/upgrade, cap 1550. Minion Slayer 3.5% / 5%. Role-quest rework: 1.5/s in-lane rate, −75% → 0% off-lane penalty, recall lock, roaming allowance. Top +11% XP and +80 XP per takedown. Mid gets 6% AD/AP instead of Empowered Recall. Bot takedown gold 50 → 40. |
| 26.10 | Minion aggro change; no numbers |
| 26.11 | Mid quest AD/AP 8% |
| 26.12 | Top Teleport shield 35% for 10 s |
| 26.13 – 26.15 | No economy changes |
| 26.16 | Support quest gold: World Atlas 18/18, Runic Compass 21/21. Off-lane penalty −33% until level 5. |
| 26.17, 26.18 | No economy changes (26.18: Baron bug fix) |
| 26.19 | Top Teleport cooldown 420 → 390 s. World Atlas and Runic Compass HP and regen stats. |
| 26.20 – 26.22 | No SR economy changes |
| 26.23 | Mayhem and Arena only |
| 26.24 | No economy or system changes |

---

## Sources

**Wiki:**
- https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends) (last edited 16 Nov 2026)
- https://wiki.leagueoflegends.com/en-us/Melee_minion
- https://wiki.leagueoflegends.com/en-us/Caster_minion
- https://wiki.leagueoflegends.com/en-us/Siege_minion
- https://wiki.leagueoflegends.com/en-us/Super_minion
- https://wiki.leagueoflegends.com/en-us/Experience_(champion)
- https://wiki.leagueoflegends.com/en-us/Gold_(League_of_Legends)
- https://wiki.leagueoflegends.com/en-us/Champion_gold_bounties
- https://wiki.leagueoflegends.com/en-us/Objective_bounties
- https://wiki.leagueoflegends.com/en-us/Kill
- https://wiki.leagueoflegends.com/en-us/Turret
- https://wiki.leagueoflegends.com/en-us/Inhibitor
- https://wiki.leagueoflegends.com/en-us/Nexus
- https://wiki.leagueoflegends.com/en-us/Role_Quests
- https://wiki.leagueoflegends.com/en-us/World_Atlas
- https://wiki.leagueoflegends.com/en-us/Runic_Compass
- https://wiki.leagueoflegends.com/en-us/Bounty_of_Worlds
- https://wiki.leagueoflegends.com/en-us/V26.01
- https://wiki.leagueoflegends.com/en-us/Patch_(League_of_Legends)

**Official patch notes:**
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-2-notes/
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-3-notes/
- https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-N-notes/ for N = 4–24. Each was scanned for SR system and economy changes.
