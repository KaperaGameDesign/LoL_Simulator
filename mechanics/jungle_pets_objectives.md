# Summoner's Rift — Jungle, Smite/Pets, Epic Objectives, Map Systems

**Live patch:** 26.24 (client "16.24"; notes published 2026-12-08). Compiled 2026-12-09.
**Baseline:** Patch 26.1 (2026-01-08) overhauled the jungle and objectives. Patches 26.2–26.24 changed only a few jungle/objective numbers: 26.3, 26.4, 26.11, 26.12 (bugfix), 26.14 and 26.16. All 23 official notes were checked (see §6).
**Legend:** ✅ = two sources agree (wiki + official notes). 🔶 = one source only, or derived. ⚠️ = sources conflict, or the value looks stale.
**Caveat:** Pages were read through a summarizing fetch tool, not copied verbatim. Spot-check anything you hard-code.

---

## 0. Universal formulas

### Epic monster stat growth (26.1+) ✅ verified numerically
All epic monsters now use champion-style base + growth with a minimum level:

```
stat(L) = base + growth × (L − 1) × (0.7025 + 0.0175 × (L − 1))      # at L=18 the multiplier is exactly 17
L = max(minLevel, avg champion level of both teams)                    # set at spawn
```

Checks that reproduce the wiki ranges exactly:

| Check | Calculation | Result |
|---|---|---|
| Drake HP, L6 | 3625 + 375 × 3.95 | 5106.25 |
| Baron HP, L11 | 16300 + 170 × 8.775 | 17791.75 |
| Herald HP, L9 | 7000 + 700 × 6.74 | 11718 |
| Grub HP, L7 | 1300 + 200 × 4.845 | 2269 |
| Elder HP, L13 | 11500 + 575 × 10.95 | 17796.25 |

Armor and MR use the same growth on every epic: 34 + 8 and 32 + 4, giving 170 / 100 at L18.

### Non-epic camp scaling 🔶
- **Level:** camp level = average champion level, rounded, set at spawn. Extra units (e.g. Mini Krugs) spawn 1 level lower.
- **Wiki ranges:** the wiki gives only min–max values. The per-level multiplier table was not found.
- **Approximation (unverified):** if the standard curve applies, growth = (max − min) / 17.

### Leash / reset (wiki *Monsters*) 🔶
- **Leash range:** per camp (see §1). Patience drains faster the farther the monster is outside leash and the less it is hit there. Non-epics also lose patience on target swaps (up to 6).
- **Soft reset (6 s):** walks home, heals 6% max HP/s, ignores attackers. Hitting it inside leash ends the reset early, restores some patience, and pauses patience loss for 1.5 s.
- **Hard reset:** follows the soft-reset grace period. Faster heal and return. Patience recovers over 2 s at home.
- **Patience-out speed:** +20% MS (e.g. buffs 275 → 330).
- **Small monsters:** share the large monster's patience while it is alive and within 700 units. When the large monster dies, they are marked for 10 s and die if no champion engages them (auto-death since V12.22).
- **Respawn timer:** starts only when every unit in the camp is dead.
- **Minimap timers:** grey ≈ 60 s before respawn for buffs, yellow at 10 s. Small camps need sight within 10 s for an accurate timer. Timers cap at "2m+". Native client timers for non-buff camps were added in V25.17.

---

## 1. Jungle camps

Source: wiki camp pages; 26.1 notes for spawn times ✅.

| Camp (large unit) | First spawn | Respawn | HP (L1–18) | AD | AS | Armor / MR | Leash | Gold | XP | CS |
|---|---|---|---|---|---|---|---|---|---|---|
| Blue Sentinel | 0:55 (was 1:30) | 5:00 | 2300–6210 | 66–198 | 0.493 | 42 / 42 | 650 | 90 | 95–142.5 | 4 |
| Red Brambleback | 0:55 (was 1:30) | 5:00 | 2300–6210 | 66–198 | 0.493 | 42 / 42 | 650 | 90 | 95–142.5 | 4 |
| Gromp | 1:07 (was 1:42) | 2:15 | 2050–4817.5 | 70–210 | 0.425 | 42 / 42 | 450 | 80 | 120–180 | 4 |
| Greater Murk Wolf | 0:55 (was 1:30) | 2:15 | 1600–3760 | 30–90 | 0.625 | 42 / 42 | 650 | 55 | 50–75 | 2 |
| Murk Wolf ×2 (small) | 0:55 | — | 630–1480.5 | 10–30 | 0.625 | 20 / 20 | 650 | 15 each | 15–22.5 each | 1 each |
| Crimson Raptor | 0:55 (was 1:30) | 2:15 | 1200–2820 | 17–51 | 0.667 | 42 / 42 | 650 | 35 | 20–30 | 2 |
| Raptor ×5 (small) | 0:55 | — | 500–1175 | 7–21 | 1.00 | 20 / 20 | 650 | 8 each | 10–15 each | 0.4 each |
| Ancient Krug | 1:07 (was 1:42) | 2:15 | 1350–3172.5 | 57–171 | 0.613 | 42 / 42 | — | 15 | 15–22.5 | 2 |
| Krug (medium) | 1:07 | — | 650–1527.5 | 20–60 | 0.613 | 20 / 20 | — | 10 | 10–15 | 0.5 |
| Mini Krug ×6 (4 from Ancient, 2 from Krug) | on split | — | 60–141 | 13–39 | 0.613 | 20 / 20 | — | 14 each | 16–24 each | 0.25 each |
| Rift Scuttler ×2 (top/bot river) | 2:55 (was 3:30) | 2:30 | 1550–5270 | 35 (never attacks) | 0.638 | 42 / 42 | — | 55–121 | 100–150 | 4 |

### Camp totals (derived 🔶)

| Camp | Gold | XP | CS |
|---|---|---|---|
| Wolves | 85 | 80–120 | 4 |
| Raptors | 75 | 70–105 | 4 |
| Krugs | 109 | 121–181.5 | 4 |

### Monster on-hit effects
| Monster | Effect |
|---|---|
| Buffs | +5% target current HP as physical |
| Gromp | Attacks deal 100% AD as magic, +5% target current HP as magic. Attack-speed decay removed in V10.23. |
| Greater Murk Wolf, Crimson Raptor | +3% target current HP as physical |

### Rift Scuttler details
- **Move speed:** 155 out of combat, 255 when fleeing.
- **CC interactions:** 100% slow resist while not fleeing; −100% tenacity, so CC lasts 2×.
- **Shield:** none (removed in V12.22).
- **First spawn:** 1007.5–3425.5 HP (−35%). The wiki also lists −80% XP and −13% size ⚠️: the first-spawn XP malus is unconfirmed after 26.1.
- **Respawns:** after both die, only one Scuttler exists at a time.
- **Level (26.1):** no longer spawns at −1 level, so gold and XP are higher.
- **Speed Shrine:** lasts 90 s. Gives 525 sight radius and +30% MS for 1.5 s to champions who have not dealt damage in the last 5 s.
- **Voidborn Scuttler (still live per wiki, from Baron spawn at 20:00):** death aura spreads for 1.5 s. It reveals champions for 3 s and non-champions for 12 s, and sets revealed wards to 1 HP.

### Buffs

| | Crest of Insight (Blue) | Crest of Cinders (Red) |
|---|---|---|
| Duration | 120 s | 120 s |
| Main effect | Mana regen: 5% max mana + 25 per 5 s (ticks every 0.5 s). Energy users get the same formula on energy (≈ 7/s; Shen 9/s). | [Crest of Cinders](https://wiki.leagueoflegends.com/en-us/Crest_of_Cinders) on-hit, including Ezreal Q. Three true damage ticks of max(5, level) at 0, 1 and 2 s. Total 54 at 18 and 60 at 20. Subsequent hits refresh the duration. |
| Secondary | **Ability haste 10 / 15 / 20 at levels 1 / 6 / 11** (26.14; was flat 10) | Slow for 3 s at levels 1 / 6 / 11, melee 10 / 15 / 25%, ranged 5 / 7.5 / 12.5% |
| Regen | — | 0.5 / 1 / 1.5 / 3% max HP per 5 s at levels 1 / 4 / 6 / 11, out of combat with champions, turrets and epics |
| Transfer | Killer of the holder takes the buff with a refreshed duration. A buff received while dead persists through respawn. | Same |

**Buff changes in 26.1** ✅
- The 25:00 "Voidborn" corruption of red/blue is removed: no more +30% monster HP or team-wide buff after Baron spawns.
- Buffs no longer last 30 s longer when the jungler kills a champion for them (bugfix).
- ⚠️ The wiki Blue Sentinel page still describes Voidborn at 25:00. It is stale; trust the 26.1 notes.

**Draconic buff camps (Elemental Rift)** 🔶
- **Trigger:** once the rift transforms (§3), live and newly spawned Blue and Red camps become Draconic. They give improved rewards.
- **Wisp:** killing one drops a buff wisp that lasts 60 s.
- **Pickup:** if the killer had Smite, one of their allies can take the wisp. Otherwise only an ally with Smite can.
- **Detail:** 26.1 calls this "a second buff version after the Elemental Terrain transition".

### Changes to non-epic monsters in 26.x
- **26.1:** all spawn times above; junglers take 50% damage from non-epics (see §2); Scuttler no longer −1 level.
- **26.11:** bugfix, pets missed attacks on red-side Mini Krugs.
- **26.16:** a bugfix lowered "Ancient Golem AD" 🔶. That is likely the "Classic" mode, not live SR.
- **Ranked SR:** no other stat, gold or XP changes in 26.2–26.24.

---

## 2. Smite, jungle pets, jungle XP and laner penalties

### Smite (wiki *Smite* + 26.1 notes ✅)

| Stage | Unlock | Dmg vs monsters / enemy minions | Vs champions | Notes |
|---|---|---|---|---|
| Smite | — | 600 true | cannot target | 40 true vs pets |
| Unleashed Smite | 15 treats | **1000** true (was 900) | 40 true + 20% slow for 2 s | blocked by spell shields |
| Primal Smite | 35 treats (= jungle role quest done) | **1400** true (was 1200), also hits nearby monsters 🔶 | 40 true + 20% slow for 2 s | grants the pet's final buff |

**Common rules**
- Range 500. Cooldown 15 s between casts. Recharge 90 s, reduced by summoner spell haste. Max 2 charges.
- **Charges:** starts with 1 charge; the recharge/2-charge timer starts at **0:48** (was 1:20 in 25.S1.1, 1:30 before that). ⚠️ The 26.12 bugfix text says the upgrade happens at "0:45".
- **Epic auto-target:** prioritizes epics within 125 units of the cursor.
- **Damage type:** proc damage. Ignores damage amps and does not proc spell effects.
- **Healing:** none (removed in V13.20).
- **Omnivamp:** no longer applies to Smite (26.4).
- **Resists:** Smite and pet true damage ignore the new 26.1 epic resistances.

**Who can take Smite**
- **V25.09:** Smite is locked to the Jungle role in permanent SR queues.
- **Shop lock:** a Smite user can buy only consumables until they own a jungle item.
- **Items:** jungle items cannot be sold. Completing the pet quest is the only way to drop the item.

### Pet items (Gustwalker Hatchling / Mosstomper Seedling / Scorchclaw Pup)

| Field | Value |
|---|---|
| Cost / sell | 450 g / cannot be sold (V25.09) |
| Damage vs non-epic monsters | +10% (was 25% before 26.1). Excludes true damage and Smite. |
| Damage taken from non-epic monsters | **−50%** (new in 26.1) |
| Pet attack | 1/s on every monster attacking you within 650: **20–150 (lvl) + 10% bonus AD + 16% AP + 25% bonus armor + 25% bonus MR + 4% bonus HP** true damage. Ratios raised in 26.16 (were 12% / 20% / 20% / 3%). Base raised in 26.1 (was 20–90). |
| Pet attack rules | 2 trailing attacks after you stop. Cannot land the killing blow on epics (26.1 removed the epic damage cap). Leaps to the camp if far away. Can't hit 2 camps at once (26.6 fix). |
| Heal while pet attacks | 6–36 HP/s, levels 1–18 (was 14–37) |
| Heal on large-monster kill | 0 at full HP up to **max = 90 + 20 × (lvl − 1), capped at 250 (lvl 9)**. Scales +1.25% of max per 1% missing HP, delay 0.3 s. Min heal was 36–90 before 26.1, now 0. 🔶 The heal formula is our reading of the tooltip. |
| Mana on large-monster kill | 19–87, +1.25% per 1% missing mana. Bonus mana regen in jungle/river: 8.62–19.08% of missing mana. |
| Energy on large-monster kill | 15 (new in 26.1) |
| Bonus XP per large monster | +80 always, +150 on the first large monster. Comeback: +50 XP per integer level behind when > 1.1 levels below average. ⚠️ The wiki also cites a 1.5 threshold (V13.20), so its pages are inconsistent. |
| Treats | 1 per large monster. Bonus treat: 1 stored every 60 s from 1:30 (first at 2:30); every 90 s after full evolution. A large-monster kill with a stored bonus treat consumes it for +20 g (2 stacks after full evolution). |
| Evolution | **15 treats** → Unleashed Smite (was 20). **35 treats** → Primal Smite, item consumed, permanent buff (was 40). Swiftplay 15 / 30; URF 10 / 20; Nexus Blitz 10 / 20. |

### Final-evolution buffs (permanent)

| Pet | Buff | Numbers |
|---|---|---|
| Gustwalker | Gustwalker's Gait | +30% MS in brush, decaying over **1.5 s** after leaving (was 2 s, 26.1). +45% MS after a large-monster kill, decaying over 1.5 s. A kill inside brush raises the brush bonus to 45% until exit. Entering brush mid-decay holds the value, with a floor of 30%. |
| Mosstomper | Mosstomper's Courage | Shield **200–360** (lvl) that lasts until broken (was 180–300, undocumented change in 26.1). Refreshes on a camp kill or after 10 s without taking damage. |
| Scorchclaw | Scorchclaw's Slash | Gains 3 Ember stacks per 0.5 s, max 100; large-monster kill = max stacks. At full stacks, the next damaging attack or ability on a champion burns the target and enemies within 250. Burn = **5% target max HP** true, as 1.25%/s over 4 s (was 4%, undocumented in 26.1). Slows 30%, decaying over 2 s. Proc damage. |

### Jungle role quest (Role Quests system, new in 26.1) ✅
- **Progress:** 35 points; 1 point per treat fed (was 40 under the old pet quest).
- **Rewards:**
  - Unleashed Smite becomes Primal Smite.
  - +10 g and +10 XP per jungle camp ("per large monster" in the 26.1 notes).
  - +4% MS in jungle/river, 8% out of combat.
- **Role-quest changes 26.9–26.19:** none touched the jungle quest.

### Jungler penalties on lane minions (pet item passives) 🔶
- **Lane-minion XP malus:** 70% at start, decaying to 0% over game minutes (exact breakpoints not on the wiki). Not applied if ≥ 1.5 levels below the average.
- **Monster Hunter ("jungle tax"):** applies while minion gold > 40% of monster gold. Each lane minion then gives −13 g and −50% XP. Permanently removed at 14:00.

### Laner minion penalties (role quests) ⚠️ sources disagree

| Source | Rule |
|---|---|
| 26.1 notes | Top/Mid/Bot: −25% minion gold and XP outside the assigned lane until level 3. Support: −25% minion gold/XP and quest-item gold outside bot until level 3. |
| Wiki *Role Quests* (current) | Mid: −25% outside mid until level 3. Support: **−33% outside bot until level 5** (26.16 ✅). Top and Jungle: none listed. |

**Related support minion rules**
- **26.6:** supports may kill 24 minions before 5:00 without gold penalty (was 7), then 30 per 5 min (was 20).
- **26.7:** the support fast-consecutive-kill penalty was removed.

**Role-quest point penalty**
- Outside your lane, quest points are reduced by −75% (26.9; was −50%), decaying to 0% as the quest progresses.
- Every 2 min in lane banks 1 min of penalty-free roaming.

---

## 3. Epic monsters

### Overview

| Monster | Spawn | Respawn / despawn | Min lvl | HP base + growth (range) | Armor | MR | AD | Gold | XP |
|---|---|---|---|---|---|---|---|---|---|
| Void Grubs ×3 | 8:00 (V25.09) | no respawn; despawn 14:45 (14:55 in combat) | 7 | 1300 + 200 (2269–4700) | 34 + 8 (72.8–170) | 32 + 4 (51.4–100) | 12 + 2 (21.7–46) | 30 to killer only (was 20 local + 50 global) | 65 each, 2000 radius (195 for all 3) |
| Rift Herald | 15:00 (V25.09) | once; despawn 19:45 (19:55 in combat) | 9 | 7000 + 700 (11718–18900) | 34 + 8 (87.9–170) | 32 + 4 (59–100) | 99.5–250 | 100 to killer (was 200–600) | 240, 2000 radius |
| Elemental Drake | 5:00 | 5:00 after kill | 6 | 3625 + 375 (5106–10000); Mountain 4200 + 430 (+15%) | 34 + 8 (65.6–170) | 32 + 4 (47.8–100) | Ocean 70, Cloud 35 🔶 | 75 kill (was 25) | 160–400 local (lvl 6–18), comeback linear up to 2× at 4-level deficit |
| Elder Dragon | after a team's 4th drake (soul) | 6:00 | 13 (was 10) | 11500 + 575 (17796–21275) | 34 + 8 (121.6–170) | 32 + 4 (75.8–100) | 105 | 100 kill + 150 global = 850 team total (was 1350) | 650 global, 0 local (team total 3250) |
| Baron Nashor | **20:00** (was 25:00) | 6:00 | 11 | 16300 + 170 (17792–19190) | 34 + 8 (104.2–170) | 32 + 4 (67.1–100) | 175 + 20 (350.5–515) | 100 kill + 150 global = 850 (was 1525) | 650 global, 0 local (3250); losing team +25% per level behind, cap 2× |
| Atakhan | **removed in 26.1** | — | — | — | — | — | — | — | — |

**26.1 notes on epics** ✅
- Resistances rise roughly 10–30%, slowing kills. Pet and Smite true damage are unaffected.
- Most epics no longer reward laners just for being nearby.
- **Cull the Weak:** Grubs and Herald deal 50% more damage to non-champions.

### Void Grubs (wiki *Voidgrubs*, *Touch of the Void*, *Hunger of the Void*) ✅
- **Camp:** single spawn of 3 grubs at 8:00. The 240 s second wave was removed in V25.09.
- **Voidmites in the pit:** every grub spawns 4 Voidmites when combat starts and every 12 s after (12 per wave). Pit mite stats are 1.8 + 0.3 AD (3.25–6.9) and 180 + 30 HP (325–690). Their HP decays over 6 s; they give 1 g, and on-kill effects don't trigger.
- **Defensive Measures:** when a grub dies, each survivor heals 30% max + 30% missing HP. It then takes the same amount as true self-damage over 10 s (non-lethal; overheal becomes bonus HP).
- **Immunity:** CC-immune except stasis.
- **Killer heal:** the 60 HP heal on kill was removed in 26.1.
- **Touch of the Void (team):** permanent, 1 stack per grub, max 3. Non-proc damage to structures applies a true-damage burn every 0.5 s for 4 s.

| Stacks | Melee per tick / total | Ranged per tick / total |
|---|---|---|
| 1 | 4 / 32 | 2 / 16 |
| 2 | 12 / 96 | 6 / 48 |
| 3 | 16 / 128 | 8 / 64 |

Values are from 26.11 (were 3/9/12 melee and 1.5/4.5/6 ranged).

- **Hunger of the Void (3 stacks, permanent):**
  - Summons 1 allied Voidmite every 15 s while in combat with an enemy structure.
  - **Summoned Voidmite stats:** 100% of melee-minion HP (26.11; was 60%), 100% of its AD, 40% of its AS, 150% of its MS. Range 125, 0 armor/MR.
  - **Behavior:** turret attacks restore 100% of its HP (75% if allied minions are within 1000). It loses 100 HP per 5 s when its first target is an outer or inner turret. Its attacks apply Touch of the Void.

### Rift Herald (wiki *Rift_Herald* + 26.1) ✅
- **Passives:**
  - Attacks deal +20% target current HP as physical.
  - Swipe at 65.75% and 32.75% HP: 125% AD cone.
  - Charge at fight start: 2.5 s windup, 200% AD and knockback.
  - Health-based damage is capped at 50.
  - CC-immune.
- **Eye (weak spot):** a champion on-hit attack on the open Eye deals **12% max HP true**. The Eye then closes for **6 s** (was 8; on-hit no longer reduces it). It reopens at most once every 3 s and cannot open below 15% HP.
- **Eye of the Herald:** drops at the pit entrance for 20 s; one teammate of the slayer team picks it up. Summoning has a 1 s channel; the level is fixed at pickup.
- **Mercenary (summoned Herald):**
  - **Stats:** HP 2500 + 270 (4319.8–7090), MS 425, attacks deal +1.75% current HP.
  - **Open Eye:** at combat start, then every 3 s; champion attacks on it deal 40% max HP true.
  - **Rewards:** 25 g, 1 CS.
  - **Leap:** **3000 true** to a structure at all levels (was 2000–3000). Repeat charges deal 66.67% / 44.44% / 29.63% / 19.75% / 13.17% … of that. Loses 66% of current HP when it hits a structure.
  - **Rodeo (rider steers):**
    - Ride: up to 12.5 s. MS 150 → 600 over 5 s; up to +75% toward a structure, cap 1050.
    - Enemies hit: 250 true damage, knock-up and 1 s stun.
    - On a structure hit: the rider gets a 550 shield for 4 s; 5 Voidmites spawn (+1 / +2 / +3 for 1 / 2 / 3 Touch stacks); the Herald loses 66% of current HP (13.2% on a terrain hit).
    - Re-ride unlocks only after the Herald helps kill a turret.
  - **Duchess Smash:** disables Reinforced Armor on nearby turrets.
- **Turret Overgrowth (26.6 hotfix, 26.10 fix):** Herald charge, spin and auto attacks trigger the turret Crystalline Overgrowth effect.

### Dragons ✅ (stats and timers) / 🔶 (stack and soul values)

**Spawn rules**
- First drake at 5:00, random element; 5:00 respawn after each kill. Every next drake is a new, unused element.
- **Elemental Rift:** after the 2nd drake dies, the 3rd drake's element is chosen and the map becomes that element's rift. The element stays fixed from then on, and the 4th drake gives that soul.
- **Pool:** Infernal, Mountain, Ocean, Cloud, **Hextech, Chemtech (both still in pool)**. V25.05: Chemtech can again appear before the transformation.

**Dragon combat stats**
- **Dragon Breath:** +5% target current HP physical (Chemtech 4%) and 30% armor penetration.
- **Ancient Grudge:** −15% damage taken per enemy Dragon Slayer stack, max 60% (was 7%, max 28%). The old +20% damage-to-champions per stack is removed.

**Dragon Slayer per-stack buffs and Souls (no 26.x changes; last changed V25.S1.3 / V13.20)**

| Element | Per stack (1 / 2 / 3 / 4) | Soul |
|---|---|---|
| Infernal | +3 / 6 / 9 / 12% AD & AP | Damaging attack or ability triggers an explosion: 100 + 22.5% bonus AD + 13.5% AP + 2.75% bonus HP adaptive. CD 3 s. |
| Mountain | +5 / 10 / 15 / 20% armor & MR | After 5 s without damage, shield of 220 + 16% bonus AD + 12% AP + 12% bonus HP |
| Ocean | Restore 2 / 4 / 6 / 8% missing HP per 5 s ⚠️ (unverified, single source) | Damage heals 150 + 26% bonus AD + 17% AP + 7% bonus HP and restores 100 + 3.5% max mana over 4 s. 30% effective vs minions/monsters. |
| Cloud | +5 / 10 / 15 / 20% slow resist & out-of-combat MS | +15% MS (was 20% before V25.S1.3); 60% for 6 s after casting the ultimate. CD 30 s. |
| Hextech | +5 / 10 / 15 / 20 AH & +5 / 10 / 15 / 20% bonus AS | Attacks and damaging abilities deal 25 at level 1, 50 at 18, 52.94 at 20 bonus true damage and a slow (45% melee / 35% ranged, +3% per 100 bonus AD, +1% per 100 AP, +0.5% per 100 bonus HP). The slow decays over 2 s and chains to 3 enemies. CD 8 s. |
| Chemtech | +6 / 12 / 18 / 24% tenacity & heal/shield power | Below 50% HP: +13% damage dealt and damage reduction (was 11%, V25.S1.3) |

**Elder Dragon — Aspect of the Dragon**
- **Duration:** 150 s for all living allies, lost on death.
- [Aspect of the Dragon](https://wiki.leagueoflegends.com/en-us/Dragon_Slayer#Aspect_of_the_Dragon) deals 75 true damage at 25:00, increasing by 15 every 2 minutes to 225 at 45:00. Three equal ticks at 0.25, 1.25 and 2.25 s.
- **Execute (Elder Immolation):** enemy champions under 20% max HP after a 0.5 s delay, once per 2 s per target.
- **Wiki gaps:** no scaling with the number of Elders is listed.

**Elemental Rift terrain (current)**

| Rift | Changes |
|---|---|
| Infernal | Dragon-pit entrance walls burn. +10 Blast Cones. **Infernal Cinders** spawn in clusters of 2–3 every 20 s and last 3 min (more spawn on the losing side). A pickup gives +150% MS decaying over 2 s and 1 stack = 1 AH. On death you keep 5 stacks and drop 50% of the rest; dropped cinders last 30 s, pickup after 0.85 s. |
| Mountain | Rock formations near both buffs, blue-side raptors and the dragon entrance |
| Ocean | 6 brushes enlarged (2 near dragon). 12 water puddles. +4 Honeyfruit. |
| Cloud | Wind zones near buffs, dragon and raptors: +20% MS, 35% out of combat. +6 Scryer's Blooms. |
| Hextech | 4 Hex-gate pairs: each base → own wolves (one-way, from base), each base → own red (one-way), each blue buff ↔ behind Baron pit / dragon pit (two-way) |
| Chemtech | +8 Honeyfruit: shield + heal, no slow, shield decays 5%/s. +14 Scryer's Blooms: reveal, set wards to 1 HP, +40% MS for 4.5 s. Blast Cone radius doubled. 26.3 removed the Blooms just outside base gates in the Cloud and Chemtech rifts. |

All rifts: buff camps become **Draconic** (wisp mechanic, §1). After the transformation, 4 extra Faelights appear near the side lanes (§4).

### Baron Nashor ✅
- **Spawn:** 20:00. The spawn animation starts 20 s earlier. Respawn 6:00.
- **Form:** random per game, set at spawn:
  - Hunting: lightning hits 20% current HP magic, halving per successive hit.
  - Territorial: adds a small wall in front of the pit; pull of 300 units, 140% AD magic.
  - All-Seeing: adds a lateral tunnel; void rifts at the 2 furthest visible champions within 2200, 1000 magic over 3 s (flat).
- **Void Corruption:** −0.5 armor and MR per stack, max 50 (100 stacks). Stacks last 8 s; re-added in 26.1; 26.13 fixed stacks exceeding the cap.
- **Baron's Gaze:** −50% damage for 8 s from the last unit that basic-attacked him.
- **Regen:** none (V25.15 and V25.16).
- **Evolution delay:** waits 30 s out of combat before leveling.
- **Abilities (all scale with AD since 26.1):**

| Ability | Damage |
|---|---|
| Corrosion | 35% AD magic, +1 stack |
| Acid Pool | 100% AD magic; field slows 60% for 2.5 s |
| Acid Shot | 100% AD magic |
| Tentacle Knock-up | 100% AD magic, 1.25 s airborne |
| Rear AoE | 50% AD physical, 0.5 s stun |
| Ranged / spike attacks | 100% AD physical |

**Hand of Baron** 🔶 (wiki page not updated since V14.1)
- **Duration:** 180 s. Lost on death in SR; persists through death in Swiftplay (26.1). 26.21 fix: Zilean's ultimate no longer removes it.
- [Hand of Baron](https://wiki.leagueoflegends.com/en-us/Hand_of_Baron) grants 12–48 AD and 20–80 AP at kill time. The wiki samples the accelerating curve every two minutes. The model interpolates between those samples and uses the game minute as kill time.
- **Empowered Recall:** channel halved.
- **All empowered minions:** minimum MS = 92.5% of nearby champions' average, cap 500. Voidmites count as melee.

| Minion | Empowerment |
|---|---|
| Melee | +50% MS within 500 of enemy minions/turrets, +75 range, +30% size. 50→70% DR from champions (by time), 85% DR from minions, 15% DR from AoE/DoT/proc. |
| Caster | +100 range, missile 650→900, +20 AD. 50→70% DR from champions, 15% from AoE/DoT/proc. |
| Siege | +750 range, missile 1200→1600, −50% AS, +50 AD, 200-radius splash, +30% size. Vs structures 200% base AD + 300% bonus AD; vs others 100% base + 200% bonus. Stays out of turret range while it has line of sight. |
| Super | +50% MS within 800, +25% AS, +15% size |

### Atakhan ✅ removed
- Removed in 26.1 along with **Blood Roses**.
- No patch through 26.24 re-added it.
- **Historical (2025):** spawned at 20:00 in a Voracious or Ruinous form chosen by early-game damage and kills. It is not live and not modeled here.

---

## 4. Feats of Strength and seasonal map systems

**Feats of Strength: removed in 26.1** ✅
- No patch through 26.24 re-added them.
- The 2025 version (first to 3 of first blood / first turret / first 3 epic monsters → tier 3 boots upgrade) is not live.
- Tier 3 boots now come from the Mid role quest instead: free Tier 2 → Tier 3 upgrade (Gunmetal Greaves, Swiftmarch, Immortal Path, Crimson Lucidity, Chainlaced Crushers, Armored Advance, Spellslinger's Shoes).
- Symbiotic Soles was removed.

**Faelights (new in 26.1)** ✅ (no wiki page found; source is the 26.1 notes)
- **What:** rings of glowing mushrooms. Warding one makes the ward a **superward**: +25% vision radius, plus a bonus vision region that your team sees for 45 s.
- **Enemy view:** enemies see the region only with a detector or by tracking the ward via ping.
- **Locations:**
  - 4 near the base gates
  - 2 in the top/bot island brushes
  - 2 in the mid river-wall brushes
  - +4 near the side lanes after the Elemental Rift transformation
- **26.3:** the river pixel-brush Faelight reveal stops before the Scuttle pad and the epic pit entrances.

**Other live vision/map numbers (26.1 → 26.3)** ✅
- Stealth Ward trinket cooldown: 210–120 s → 170–90 s (26.1) → **210–90 s** (26.3).
- Oracle Lens duration: 6 → 8 s.
- Scryer's Bloom respawn: 260–350 s → 200–260 s. Extra Blooms appear at 15:00 or at the rift transformation, with 90–120 s respawn.

**Minion clock relevant to jungle timing (26.1)** ✅
- First wave at **0:30** (was 1:05).
- Cannon from wave 3.
- Waves every 25 s from 14:00 and every 20 s from 30:00.

**Temporary or other modes**
- "Chaos on the Rift" event (26.7) and the "Classic" mode (26.15–26.24, rotating out in January) are not part of ranked SR.
- **Swiftplay jungle values:**
  - Quest needs 25 stacks.
  - Buffs respawn in 270 s; small camps in 120 s.
  - Allies near a kill get 30% of non-epic gold.
  - Baron 12:00, Elder 15:00.
  - No Grubs or Herald.

---

## 5. Open items / unverified
- Per-level multipliers for non-epic camps. The wiki gives only L1/L18 endpoints.
- The modeled Red Buff slow uses the wiki tooltip values. The simulation tracks its duration, without modeling target movement.
- Smite timing: the 2-charge timer starts at 0:48 per the wiki, 0:45 per the 26.12 bugfix text. It's unclear whether the 2nd charge is available at 0:48 or at 0:48 + 90 s.
- Hand of Baron between the listed two-minute samples is approximate.
- Ocean per-stack value (2/4/6/8%). Drake ADs other than Ocean (70) and Cloud (35).
- Drake global gold (only the 75 kill gold is confirmed).
- Laner off-lane minion penalty: the 26.1 notes and the current wiki disagree (§2).
- Scuttler first-spawn −80% XP malus after 26.1. Whether the 20:00 Voidborn Scuttle vision effect is still live (wiki says yes; no patch says otherwise).
- Pet lane-minion XP malus decay breakpoints. Exact comeback-XP threshold (1.1 vs 1.5 levels).

## 6. Sources
- **Official notes:**
  - 26.1: https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/ (main baseline; also the Swiftplay section)
  - 26.2–26.3: https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-N-notes/
  - 26.4–26.24: https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-N-notes/
  - All 23 were checked. Relevant: 26.3, 26.4, 26.6, 26.7, 26.9, 26.11, 26.12, 26.13, 26.14, 26.16, 26.19, 26.21. No relevant changes: 26.5, 26.8, 26.10 (minor), 26.15, 26.17, 26.20, 26.22, 26.23, 26.24.
- **Season preview:** https://www.leagueoflegends.com/news/dev/dev-2026-season-one-gameplay-preview/
- **Wiki, jungle:**
  - https://wiki.leagueoflegends.com/en-us/Jungling
  - https://wiki.leagueoflegends.com/en-us/Monsters
  - https://wiki.leagueoflegends.com/en-us/Blue_Sentinel
  - https://wiki.leagueoflegends.com/en-us/Red_Brambleback
  - https://wiki.leagueoflegends.com/en-us/Gromp
  - https://wiki.leagueoflegends.com/en-us/Greater_Murk_Wolf
  - https://wiki.leagueoflegends.com/en-us/Crimson_Raptor
  - https://wiki.leagueoflegends.com/en-us/Ancient_Krug
  - https://wiki.leagueoflegends.com/en-us/Rift_Scuttler
  - https://wiki.leagueoflegends.com/en-us/Crest_of_Insight
  - https://wiki.leagueoflegends.com/en-us/Crest_of_Cinders
- **Wiki, Smite and pets:**
  - https://wiki.leagueoflegends.com/en-us/Smite
  - https://wiki.leagueoflegends.com/en-us/Jungle_pet
  - https://wiki.leagueoflegends.com/en-us/Gustwalker_Hatchling
  - https://wiki.leagueoflegends.com/en-us/Mosstomper_Seedling
  - https://wiki.leagueoflegends.com/en-us/Scorchclaw_Pup
  - https://wiki.leagueoflegends.com/en-us/Role_Quests
- **Wiki, epics:**
  - https://wiki.leagueoflegends.com/en-us/Voidgrubs
  - https://wiki.leagueoflegends.com/en-us/Touch_of_the_Void
  - https://wiki.leagueoflegends.com/en-us/Hunger_of_the_Void
  - https://wiki.leagueoflegends.com/en-us/Rift_Herald
  - https://wiki.leagueoflegends.com/en-us/Baron_Nashor
  - https://wiki.leagueoflegends.com/en-us/Hand_of_Baron
  - https://wiki.leagueoflegends.com/en-us/Dragon
  - https://wiki.leagueoflegends.com/en-us/Elemental_Rift
  - https://wiki.leagueoflegends.com/en-us/Dragon_Slayer
  - https://wiki.leagueoflegends.com/en-us/Dragon_Soul
  - https://wiki.leagueoflegends.com/en-us/Elder_Dragon
  - https://wiki.leagueoflegends.com/en-us/Aspect_of_the_Dragon
  - https://wiki.leagueoflegends.com/en-us/Ocean_Drake
  - https://wiki.leagueoflegends.com/en-us/Cloud_Drake
- **Secondary:** allthings.how and sheepesports 26.1 summaries (search snippets only), used to cross-check the Atakhan/Feats removal and the 0:55 camp spawns.
