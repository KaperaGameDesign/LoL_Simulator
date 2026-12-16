# League of Legends — Core Combat Formulas

- **Scope:** general combat rules for the tool. Target: **PBE / season 2027 (patch 27.1)**.
- **Sources:** the LoL wiki and official patch notes (compiled 2026-12-09, live 26.24), checked against the PBE game files. Numbers for specific champions, items and runes come from the data (`data/normalized/pbe`, see `docs/DATA_MODEL.md`), not from this file.
- **Flag legend:**
  - ✔ **PBE** means the rule was confirmed in the PBE Practice Tool (test ID from `verification/PRACTICE_TOOL_TESTS.md`, case in `verification/cases/`).
  - ⚠️ **UNCERTAIN / CONFLICT** means sources disagree or a detail is unverified.
  - 🆕 means the rule changed in 2025 or 2026.

---

## 0. Changes in 2025–2026 that affect formulas

| Patch | Change | Source |
|---|---|---|
| 🆕 **25.S1.3** (Feb 2025) | Default **attack speed cap went from 2.5 to 3.003** on Summoner's Rift and Swiftplay. This is the first cap change since release. | Attack_speed wiki (Trivia); 25.S1.3 coverage (Dexerto, Dot Esports) |
| 🆕 **25.S1.3** | True damage is now **affected by damage amplifiers**, with exceptions listed in §3.6. | True_damage wiki |
| 🆕 25.04 | Infinity Edge: cost 3600 → 3450, AD 70 → 65. | Infinity_Edge wiki |
| 🆕 25.14 | Kled's Bear Trap on a Rope no longer applies Grievous Wounds. | Grievous_Wounds wiki |
| 🆕 **26.01** (Jan 2026) | **Base crit damage 175% → 200%.** It had been 175% since V10.23. | Critical_strike wiki; Patch 26.1 notes |
| 🆕 **26.01** | Infinity Edge: bonus crit damage **40% → 30%**, AD 65 → 75, cost 3450 → 3500. | Infinity_Edge wiki |
| 🆕 **26.01** | Champion crit modifiers were re-expressed as "X% of bonus crit damage." See §3.7. | Patch 26.1 notes |
| 🆕 **26.01** | **Omnivamp** now heals **100% of post-mitigation damage**, reduced to **33%** versus minions and monsters for area, damage-over-time and pet damage. Before this it was a 20% penalty versus minions and monsters. | Omnivamp wiki; Patch 26.1 notes |
| 🆕 26.01 | **Level cap 20** exists, but only through the **top-lane role quest** reward. Everyone else still caps at 18. | Patch 26.1 notes |
| 🆕 26.04 | Omnivamp **no longer applies to Smite or Ignite** damage. | Patch 26.4 notes; Omnivamp wiki |
| 🆕 **26.09** | **Damage-dealt modifiers now stack additively instead of multiplicatively.** Damage-received modifiers still stack multiplicatively. Damage amplifiers are dealt as a separate damage instance. ⚠️ The wiki page is marked "outdated" and carries "PENDING FOR TEST: are there any exceptions after V26.09?" | Damage_modifier wiki (Patch History) |
| 🆕 26.09 | **Arena only:** the AS cap is 4, and some augments can exceed it. Summoner's Rift is **not** affected. | Patch 26.9 notes (Arena → General Changes) |
| 14.1 (Jan 2024) | **Lethality is flat**: the full value applies at every level, and the old level scaling was removed. It has not changed since. | Lethality wiki |
| 14.16 (Aug 2024) | Early-level death timers increased. Level 1 is now 10 s, previously 6 s. The current BRW table is in §5. | Death wiki; search results on the 14.16 change |
| 13.3 | Tenacity is capped at 100%. **No tenacity formula change was found for 2025–2026.** | Tenacity wiki |
| 13.3 | Grievous Wounds was unified at **40%**, and the separate enhanced tier was removed. **No change in 2025–2026 except the source removal above.** | Grievous_Wounds wiki |

The cap and lethality changes above are summarized from these sources:
- https://wiki.leagueoflegends.com/en-us/Attack_speed
- https://wiki.leagueoflegends.com/en-us/Critical_strike
- https://wiki.leagueoflegends.com/en-us/Infinity_Edge
- https://wiki.leagueoflegends.com/en-us/Omnivamp
- https://wiki.leagueoflegends.com/en-us/Damage_modifier
- https://wiki.leagueoflegends.com/en-us/True_damage
- https://wiki.leagueoflegends.com/en-us/Lethality
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/
- https://leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-4-notes
- https://leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-9-notes
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-2025-s1-3-notes/

---

## 1. Champion stat growth

### 1.1 Formula

This formula applies to the 7 "growing" stats: AD, armor, MR, health, health regen, mana and mana regen.

```
Stat(n) = base + bonus + g × (n − 1) × (0.7025 + 0.0175 × (n − 1))

  n     = champion level (1..18; up to 20 for the top-lane role quest)
  g     = per-level growth value (e.g. hpperlevel)
  bonus = flat bonus from items/runes/etc.
```

The increase gained when reaching level n (valid for n ≥ 2):

```
ΔStat(n−1 → n) = g × (0.65 + 0.035 × n)
  level 1→2   = 0.72 × g
  level 17→18 = 1.28 × g
  level 19→20 = 1.35 × g
```

The level multiplier `M(n) = (n − 1) × (0.7025 + 0.0175 × (n − 1))` has these useful values:

| n | 1 | 2 | 6 | 11 | 16 | 18 | 20 |
|---|---|---|---|---|---|---|---|
| M(n) | 0 | 0.72 | 3.95 | 8.775 | 14.475 | **17.0** | 19.665 |

At level 18, M = 17 exactly, so a level-18 stat is `base + 17 × g`, the same as linear growth.

**Worked example: Jinx HP.** Jinx has base 610 and hpperlevel 105.

```
Lv 11: 610 + 105 × 10 × (0.7025 + 0.175) = 610 + 105 × 8.775 = 1531.375
Lv 18: 610 + 105 × 17 × (0.7025 + 0.2975) = 610 + 1785       = 2395
```

### 1.2 Attack speed growth

Attack speed uses its own formula. Level growth counts as **bonus AS** and is multiplied by the AS ratio.

```
TotalAS(n) = AS_base + [AS_bonus + g_AS × (n − 1) × (0.7025 + 0.0175 × (n − 1))] × AS_ratio

  AS_base  = base attack speed
  AS_ratio = attack speed ratio (scales ALL bonus AS)
  g_AS     = bonus-AS growth per level, as a fraction (DDragon gives it in %)
  AS_bonus = bonus AS from non-level sources (fraction, e.g. 0.40 = 40%)
```

**Wiki example: Twisted Fate at level 10.** The bonus AS from levels is `2.5% × 9 × (0.7025 + 0.0175 × 9) = 19.35%`.

✔ **PBE:** the growth formula matches the HUD for Katarina, Xerath and Ryze (G1, G3).

### 1.3 Where the numbers come from

Base stats, growth, AS ratio and attack timing are read from the PBE character files by `scripts/normalize.py` into `data/normalized/pbe/champions/<Alias>.json`. Field meanings are in `docs/DATA_MODEL.md`. CommunityDragon is the authority: Data Dragon has known errors (e.g. Jinx AD growth 0 instead of 3) and is not used for data.

**Sources:** https://wiki.leagueoflegends.com/en-us/Champion_statistic, https://wiki.leagueoflegends.com/en-us/Attack_speed

---

## 2. Attack speed

### 2.1 Total attack speed

```
TotalAS = AS_base + AS_ratio × ΣBonusAS            (ΣBonusAS as fraction; level growth included)
  If AS_ratio == AS_base (true for most champions):  TotalAS = AS_base × (1 + ΣBonusAS)

AttackTimer (seconds per attack) = 1 / TotalAS
```

- Bonus AS from all sources **stacks additively**, 1:1.
- Champion AS growth ranges from 0.5% to 6% per level. Bel'Veth has no AS growth.
- ✔ **PBE (G1):** ability formulas that scale with "bonus attack speed" use ΣBonusAS **as a fraction** (0.40 = 40%), level growth included. Example: Katarina R physical damage = 16% × (1 + 3.125 × ΣBonusAS) × bonus AD.
- ✔ **PBE (T1): "total attack speed" multipliers** (Jinx Get Excited!, Bel'Veth Endless Banquet, Taric Bravado) multiply the whole value after bonuses: `TotalAS = (AS_base + AS_ratio × ΣBonusAS) × multiplier`. Jinx level 18 with 112% bonus AS: 1.325 → **1.66** with one passive stack (×1.25; a plain +25% bonus would give 1.48).
- ✔ **PBE (T1):** the multiplier does **not** count as bonus AS. The HUD still shows 112% bonus AS, so bonus-AS scalings ignore it. The engine keeps it in `attackSpeedMultiplier`, separate from bonus AS.

**Wiki example: Twisted Fate** (ratio 0.651, 112.35% bonus).

```
0.625 + 0.65100002288818 × 1.1235 ≈ 1.3564
```

**Example: Jinx at level 18 with 100% bonus AS from items.** Her base and ratio are both 0.625, and growth is 1%.

```
growth bonus = 1% × 17 × 1.0 = 17%
TotalAS = 0.625 × (1 + 0.17 + 1.00) = 1.35625
```

### 2.2 Cap and floor (Summoner's Rift)

```
AS_max = 3.003   (🆕 since 25.S1.3; was 2.5)   → 0.333 s per attack
AS_min = 0.2                                      → 5 s per attack
```

⚠️ **Many tools and guides still use the 2.5 cap. That value is outdated.** In Arena the cap is 4 (26.09), and other Featured Game Modes may differ.

**Exceptions** (wiki list):

| Effect | Rule |
|---|---|
| Bel'Veth, Death in Lavender | Cap is 9999 at all times |
| Jinx, Get Excited! | Cap is 90 while active |
| Hail of Blades (rune) | Cap is 90 while active |
| Kennen, Lightning Rush | Cap is raised by the amount gained |
| Varus, Living Vengeance | Cap is 3.33 while active |
| Urgot, Purge | Fixed at 3.0, independent of AS stats |
| Sion, Glory in Death | Cap and floor are both 1.75 |
| Zeri, Burst Fire | Cap is 1.5. Lightning Crash can exceed it. Excess bonus AS converts to AD. |
| Graves | Special calculation; cannot reach the cap |
| Jhin | Gains no AS from bonuses except growth; cannot reach the cap |

### 2.3 Windup

```
WindupPercent      = attackCastTime / attackTotalTime        (newer data)
                   = 0.3 + attackOffset                       (older data, "attackDelayCastOffsetPercent")
baseWindupTime     = WindupPercent / AS_base
currentTotalTime   = 1 / TotalAS

currentWindupTime  = baseWindupTime + WindupModifier × (currentTotalTime × WindupPercent − baseWindupTime)
  WindupModifier defaults to 1 → currentWindupTime = currentTotalTime × WindupPercent
  If AS_base == AS_ratio and WindupModifier == 1:
     currentWindupTime = baseWindupTime / (1 + ΣBonusAS)
```

- Most champions have a windup of about 15–30% of the attack's total time.
- ✔ **PBE (G2):** Katarina `0.3 + (−0.15)` = 15% → 0.228 s at 0.658 AS; measured 0.229 s. The spell-level `spellCastTime` (0.325) is **not** the windup.
- ✔ **PBE (G2b):** with WindupModifier 1 the windup shrinks fully with AS: 0.15 / 1.552 = 0.0967 s; measured 0.0972 s.
- Windup % per champion comes from the PBE data (`attackTiming()` in `engine/src/stats.ts`). Where the wiki differs (e.g. Jinx 16.875% vs data 17.7%), the data wins.

### 2.4 Anatomy of a basic attack, cancelling and attack resets

The **attack timer** `T = 1 / TotalAS` starts when the windup starts. One attack, step by step:

| Phase | Duration | What happens | Can be cancelled? |
|---|---|---|---|
| **Windup** | `currentWindupTime` (§2.3) | The champion must stand still. | Yes, by any other command (move, stop, most abilities), death, the target becoming untargetable, invisible or out of range. A cancelled windup **launches nothing** and resets the attack timer to 0, so a new windup can start right away. The last server tick (0.033 s) before launch cannot be cancelled by move or stop. |
| **Launch** | 1 server tick | Melee: damage lands immediately. Ranged: the projectile spawns and hits after its travel time (missile speed from data). **On-attack** effects trigger here, **on-hit** effects when the attack connects (§3.8). | No |
| **Recovery** ("wind-down") | rest of the animation | Purely cosmetic. The champion can move, cast or use items with **no penalty**. Doing so is called *stutter-stepping*; keeping distance while doing it is *kiting*. After launch there is a one-tick input lockout. | Yes, freely |
| **Cooldown** | until `T` has elapsed (overlaps the recovery) | New attack commands are ignored; moving and casting are allowed. | — |

**What this means for the simulator (stage 3):**
- Cancelling the recovery does **not** make the next attack come sooner. Only an attack reset does. It frees the time between launch and the next attack (`T − windup`) for moving or casting abilities.
- An ability cast **after launch** costs no attack time unless its cast time ends after `T`. An ability cast **during windup** cancels that attack (lost damage, the timer restarts). Abilities with a cast time also lock out attacks while casting.
- **Attack reset:** the ability sets the attack timer to 0.
  - During the cooldown, the remaining cooldown is skipped, so the next windup can start right away. The best pattern is attack → launch → reset ability → attack.
  - During the windup, the current attack is cancelled, which is worse.
  - The data marks resets with the spell tag `Trait_AttackReset` (`mSpellTags`; 84 champions on PBE, e.g. Katarina E, Fiora E, Vayne Q, Sivir W, Jax W, Darius W).
  - Known tag errors listed by the wiki:
    - Sett E and Sylas R have the tag but don't reset.
    - Twisted Fate W, Warwick R recast and Hextech Rocketbelt reset without the tag.
    - Leona Q, Shyvana Q and Volibear Q reset and also don't put the timer on cooldown.
- **Uncancellable windups** (some empowered attacks, e.g. Darius W, Garen Q, Blitzcrank E, Camille Q) cannot be stopped by crowd control or by leaving range. Abilities with **no** cast time can still be used during them.
- The server runs at **30 ticks/s** (0.033 s), so all timings are effectively rounded to ticks. In-game measurements are accurate to ±1 tick.

**Sources:** https://wiki.leagueoflegends.com/en-us/Attack_speed (attack timer, windup, cap trivia), https://wiki.leagueoflegends.com/en-us/Basic_attack (interruption, grace periods, attack reset, uncancellable windup), https://wiki.leagueoflegends.com/en-us/Stutter-stepping

---

## 3. Damage

### 3.1 Armor and MR damage multiplier

Armor and MR use the same formula, with R standing for the effective armor or MR after penetration.

```
R ≥ 0 :  multiplier = 100 / (100 + R)
R < 0 :  multiplier = 2 − 100 / (100 − R)
post_mitigation = raw × multiplier
raw = post_mitigation × (1 + R/100)          (inverse, R ≥ 0)
```

| R | −100 | −20 | 0 | 25 | 100 | 200 | 300 |
|---|---|---|---|---|---|---|---|
| Multiplier | 1.5 | 1.1667 | 1.0 | 0.80 | 0.50 | 0.333 | 0.25 |

- Positive resistances have **no diminishing returns** in effective HP: every point adds 1% EHP.
- Negative resistances cap out at taking double damage.

### 3.2 Order of penetration and reduction

The wiki gives the same order for armor and MR.

```
1. Flat reduction          (can push resistance BELOW 0)
2. Percentage reduction    (applies only if resistance > 0)
3. Percentage penetration  (applies only if resistance > 0)
4. Flat penetration / Lethality  (cannot reduce below 0)
```

Further rules:
- The calculation is done on **base and bonus resistance separately**.
- *Bonus* % penetration hits only the bonus portion.
- If step 1 drives the resistance to 0 or below, steps 2–4 do nothing. For example, 18 armor with 30 flat reduction becomes −12.
- Penetration changes resistance only for the damage calculation. Reduction actually changes the target's stat, so it affects allies' damage too.

**Stacking:**
- Flat reduction and flat penetration stack additively.
- Percentage reduction and percentage penetration each stack **multiplicatively**.

```
cumulative % = 1 − Π(1 − p_i)        e.g. 20% & 30% reduction → 44%
```

⚠️ **CONFLICT, how flat reduction is split between base and bonus:**
- The Armor_penetration page says flat armor reduction "is distributed proportionally between base armor and bonus armor", and its worked example below uses that proportional split.
- The Magic_penetration page, and reportedly another section of the armor page, say flat reductions hit **bonus first, then base** once bonus reaches 0, "unless noted otherwise."

The split matters only when later steps treat base and bonus differently, i.e. bonus % pen. **Make it a configurable option in the tool.**

**Wiki worked example** (proportional split). The target has 300 armor (100 base + 200 bonus). The attacker applies 30 flat reduction, 30% reduction, 45% **bonus** armor pen and 10 lethality.

```
1. flat −30 split 1:2   → base 90,  bonus 180   (270)
2. ×0.70                → base 63,  bonus 126   (189)
3. bonus × 0.55         → base 63,  bonus 69.3  (132.3)
4. −10 lethality        → 122.3
damage multiplier = 100 / 222.3 = 0.4498  → 1000 raw physical = 449.8 post-mitigation
```

### 3.3 Lethality, which is **flat**

```
Lethality = flat armor penetration, full value at all levels (no level scaling since V14.1)
effectiveArmor = max(0, armorAfterSteps1to3 − Lethality)
```

- Example: 20 lethality against 30 armor is treated as 10 armor.
- Gold value: lethality 30 g per point, % armor pen 41.67 g per %.
- ⚠️ Pre-2024 references used `Lethality × (0.6222 + 0.3778 × level/18)`. **That formula is obsolete.**
- Flat magic penetration is also flat, applied at step 4 and never below 0.

### 3.4 Damage modifiers (amplification and reduction) 🆕

```
Damage DEALT modifiers (amplifiers, e.g. +X% damage):   ADDITIVE since V26.09
   dealtMult = 1 + Σ amp_i                      (e.g. +10% and +8% → ×1.18; pre-26.09 was ×1.188)
Damage RECEIVED modifiers (% damage reduction):          MULTIPLICATIVE (unchanged)
   receivedMult = Π (1 − DR_i)                  (e.g. 20% and 10% DR → ×0.72)
   Armor/MR multiplier is one of these received factors.

final = raw × dealtMult × resistMult × receivedMult  − (post-mitigation flat reductions)
```

Rules from the wiki:
- Flat damage reduction applies either **pre-mitigation** or **post-mitigation**, depending on the source:
  - Pre-mitigation examples: Fizz passive, Leona passive, Amumu, Guardian's Horn.
  - Post-mitigation examples: Bone Plating, Warden's Mail.
- Flat reduction applies **per damage instance**, so each DoT tick is reduced.
- Flat reduction does **not** work against true damage.
- Ignite and Smite are **not** affected by damage modifiers.
- Doran's "Helping Hand" flat bonus damage is added **after** modifiers.
- 🆕 26.09: damage amplifiers are now dealt as a separate damage instance and interact with "pre-modifier" effects. Examples: Illaoi Test of Spirit, Zed Death Mark.

✔ **PBE (assumption test A2, 2026-12-10):** amplifiers add up. Xerath lvl 6, Q 302 → Press the Attack 326 (+8%) → + Coup de Grace 350 (+16%; multiplying would give 352) → + Horizon Focus 520 with 293 AP (413.7 × 1.26 = 521; multiplying would give 528). Floating damage numbers drop the decimals.

✔ **PBE (A4, user's knowledge):** damage uses the stats at the moment it lands, not at the cast. Ability haste counts at the cast, since the cooldown starts then.

### 3.5 True damage

- True damage ignores armor, MR and generic damage reduction. The wiki's examples are Unbreakable Will and Exhaust.
- It is still absorbed by shields and blocked by invulnerability. Spell shields block ability or summoner true damage unless stated otherwise. Parries block true damage from attacks and on-hits.
- 🆕 Since 25.S1.3, true damage **is amplified by damage amplifiers**, with these exceptions:
  - Vladimir's Hemoplague does not amplify it. The wiki calls this a bug.
  - Jungle item damage, Smite and Ignite cannot be amplified at all.

### 3.6 Critical strike 🆕

```
critMultiplier (base)          = 2.00   (200%, since V26.01; was 1.75 V10.23–V25.x)
bonusCritDamage (base)         = critMultiplier − 1 = 1.00
Infinity Edge                  = +0.30 bonus crit damage (V26.01; was +0.40)  → 2.30
Crit damage bonuses stack additively (in most cases).

Expected (average) multiplier  = 1 + critChance × (critMultiplier − 1)
  e.g. 60% crit, with IE: 1 + 0.6 × 1.30 = 1.78
Crit chance is capped at 100%.
```

- **Infinity Edge (26.01):** 3500 g; 75 AD, 25% crit, +30% crit damage.
- **Randomness:** crits are **pseudo-random**, not true RNG. Each failed roll raises the next chance, and the streak modifier is capped at 5. For damage calculators, use the expected value above. A deterministic model of the pseudo-random distribution was **not** extracted.
- **Formula change in 26.01:** many abilities now scale as "X% of **bonus** crit damage," i.e. `ability crit = 1 + X × (critMultiplier − 1)`.

### 3.7 Champion crit modifiers

These are from the Patch 26.1 notes. Each entry shows the multiplier without Infinity Edge, then with it.

```
Yasuo, Yone base crit      : 90% of total crit       → 1.80× / 2.07×
Senna base crit            : 90% of total            → 1.80× / 2.07×
Jhin                        : 75% multiplicative mod  → 1.50× (base)  ⚠️ with-IE value not stated in notes
Ashe passive                : "100% (up to 2/2.3x)" per 26.1 notes  ⚠️ wiki text says her crits deal
                              no bonus damage but empower the slow; check current kit wording
Samira Q                    : 50% of bonus           → 1.50× / 1.65×
Samira R                    : 100% of bonus          → 2.00× / 2.30×
Akshan passive 2nd shot     : 100% of bonus          → 2.00× / 2.30×
Caitlyn Headshot            : 100% of bonus crit dmg → +0–100% / 130% total AD
Graves                      : full-hit crit = 2× a non-crit (mid-patch 26.1 rework)
Garen E                     : 30% of bonus           → 1.30× / 1.39×
Kennen W (26.09)            : 140% (+40% of bonus crit damage)
```

The 26.1 notes also changed many other ability crits, including Aphelios, Tristana, Sivir, Zeri, Lucian, Xayah, Gangplank, Miss Fortune, Smolder, Kindred, Shaco, Viego, Rengar and Nilah. ⚠️ Values may have changed again in later 2026 patches. Pull per-ability values from CDragon spell data rather than this list.

### 3.8 On-hit vs on-attack

- **On-attack** effects trigger when the basic attack **windup completes**.
- **On-hit** effects trigger when the attack **connects**.
- Blinded, missed or dodged attacks deal no damage and apply **no on-hit** effects, with some exceptions for empowered attacks.
- Some abilities apply on-hit at reduced **on-hit effectiveness**. Examples:
  - Master Yi Double Strike: 75%
  - Katarina Death Lotus: 25/30/35%
  - Urgot Purge: 50%
  - Azir: 67%
  - Akshan: 30%
  - Aphelios Onslaught: 25%
- ✔ **PBE (K2):** reduced effectiveness scales the **whole** item effect: flat damage (Wit's End 23.8 → 5.96 per Katarina R knife), % current health (BotRK 10% → 2.5%), and procs every N hits (Fatetaker: every knife counts toward 3 hits, each proc at 25%). On-attack items (Terminus) trigger from such hits too.
- ⚠️ The wiki page did not state whether on-hit damage can crit. Generally it does not, but this is not verified here.

### 3.9 Adaptive force

```
1 Adaptive Force = 0.6 bonus AD  OR  1 AP
Type: bonus AD > AP → AD;  AP > bonus AD → AP;  tie → champion's adaptive type
```

- Champion-passive AD and AP are **ignored** when choosing the type.
- Item-passive AD and AP **count**, with some exceptions such as Staff of Flowing Water Rapids, Riftmaker Void Infusion and Muramana Awe.
- Example: 9 AF = 5.4 bonus AD or 9 AP.
- ✔ Practice Tool 2026-12-09 (test S2, Katarina): 20 AD vs 20 AP and 40 vs 40 both went to AP, Katarina's type; 40 AD vs 0 AP went to AD.

**Sources:**
- https://wiki.leagueoflegends.com/en-us/Armor
- https://wiki.leagueoflegends.com/en-us/Magic_resistance
- https://wiki.leagueoflegends.com/en-us/Armor_penetration
- https://wiki.leagueoflegends.com/en-us/Magic_penetration
- https://wiki.leagueoflegends.com/en-us/Lethality
- https://wiki.leagueoflegends.com/en-us/Damage_modifier
- https://wiki.leagueoflegends.com/en-us/True_damage
- https://wiki.leagueoflegends.com/en-us/Critical_strike
- https://wiki.leagueoflegends.com/en-us/Infinity_Edge
- https://wiki.leagueoflegends.com/en-us/On-hit_effect
- https://wiki.leagueoflegends.com/en-us/Adaptive_force
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/
- https://leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-9-notes

---

## 4. Cooldowns, crowd control, movement, sustain

### 4.1 Ability haste

```
Cooldown = BaseCooldown × 100 / (100 + AH)
EquivalentCDR = AH / (100 + AH)
Cap: 500 haste (each of ability / basic / ultimate haste) = 83.3% CDR
```

- **Examples:**
  - 100 AH halves cooldowns.
  - 60 AH on a 10 s cooldown gives 6.25 s (37.5% CDR).
  - 20 summoner spell haste on Flash (300 s) gives 250 s.
- Basic-ability haste and ultimate haste add to AH for those slots only.
- Summoner spell haste and item haste use the same formula. For example, 10 item haste turns a 1 s Sheen cooldown into 0.91 s.
- ✔ **When the cooldown starts** (user, 2026-12-09): after the cast time ends. For charged or channelled abilities it starts on release or at the end of the channel; for recast ultimates (Xerath R) after the last recast.

### 4.2 Tenacity

```
Within a group: total = 1 − Π(1 − t_i)    (multiplicative)
Groups add:     Tenacity = (1 − Π(1−A_i)) + (1 − Π(1−B_i)) + (1 − Π(1−C_i)) ...
Cap 100%. Negative tenacity (e.g. Brittle −30%) lengthens CC.
CCduration = baseDuration × (1 − Tenacity)
```

- Duration is fixed when the CC is applied. Gaining tenacity later does not shorten it.
- ⚠️ The extraction also said durations cannot be reduced below 0.3 s. I could not re-verify the exact wording.
- Tenacity does **not** affect airborne, drowsy, nearsight, stasis or suppression.
- Tenacity **does** reduce slow *duration*.
- **Wiki example:** Mercury's 30% and Wit's End 20% give `1 − 0.7 × 0.8 = 44%`. Adding Brittle −30% leaves **14%**.
- ✔ Practice Tool 2026-12-09 (test S3): Mercury's, the tenacity shard, Endless Hunger, Sterak's Gage and Elixir of Iron all multiply in one group: 41% → 52% → 62% → 71%. The stat panel rounds to whole percent.

### 4.3 Slows and slow resist

```
Only the STRONGEST slow applies; others are ignored until it expires.
Same-debuff slows refresh, don't stack.
SlowResist stacks multiplicatively:  SR_total = 1 − Π(1 − sr_i)      (since V10.4)
effectiveSlow = strongestSlow × (1 − SR_total)
```

- Example: a 40% slow against 50% slow resist becomes a 20% slow.
- Example: Swiftmarch (40% slow reduction, 26.1) plus Stormraider's Surge (50%) gives `1 − 0.6 × 0.5 = 70%` slow resist.
- Self-slows are also reduced by slow resist.

### 4.4 Movement speed

```
raw = (BaseMS + ΣFlat) × (1 + ΣAdditive%) × Π(1 + Multiplicative%_i) × (1 − effectiveSlow)

Soft caps on raw:
  raw > 490          : final = raw × 0.5 + 230
  415 < raw ≤ 490    : final = raw × 0.8 + 83
  220 ≤ raw ≤ 415    : final = raw
  0 ≤ raw < 220      : final = 110 + raw × 0.5
  raw < 0            : final = 110 + raw × 0.01
```

The caps are continuous at the boundaries: 415 → 415, 490 → 475, 220 → 220.

✔ Practice Tool 2026-12-09 (test S4): Katarina lvl 18 with Boots of Swiftness, 2× Aether Wisp and Celerity has raw 431.8 and shows 428 (431.8 × 0.8 + 83 = 428.4). The stat panel truncates MS.

**Wiki example: Nocturne.**

```
345 base + 55 flat = 400 → ×1.39 additive = 556 → ×1.40 × 1.50 multiplicative = 1167.6
slow 70% with 25% SR → effective 52.5% → ×0.475 = 554.61 → >490: 554.61×0.5+230 = 507.3
```

Boots (26.1) give flat MS:
- Basic Boots: +25
- Swiftmarch: +65
- Crimson Lucidity: +45
- Most other tier-2 boots: +45

### 4.5 Heal and shield power, and Grievous Wounds

```
Heal/Shield = base × (1 + ΣHSP) × Π(other heal modifiers)        (HSP additive with itself,
                                                                  multiplicative with others)
Healing received under GW = heal × (1 − 0.40)
```

- **Heal and shield power** affects self and outgoing heals and shields, and drain effects.
- It does **not** affect health regen, life steal, omnivamp, physical vamp or spell vamp.
- The wiki gives no explicit ordering between HSP and GW. Both are multiplicative, so the order does not change the result.
- **Grievous Wounds:**
  - 40% at every source since V13.3. There is no enhanced tier anymore.
  - It reduces self-healing, incoming healing, **health regeneration** and vamp healing.
  - It does **not** reduce shields.
  - It does **not stack**. Separate sources overlap, and the same source refreshes.
  - It applies even if the triggering damage was fully absorbed by a shield (V13.7).
  - Sources: Ignite, Bramble Vest, Thornmail, Executioner's Calling, Mortal Reminder, Chempunk Chainsword, Oblivion Orb, Morellonomicon, Katarina R, Varus E, Singed under R.
- **Example:** a 300 heal with 15% HSP under GW gives `300 × 1.15 × 0.6 = 207`.
- ⚠️ The wiki does not give the GW debuff duration (item sources typically last 3 s). Read it from item or spell data.

### 4.6 Life steal, omnivamp and physical vamp

```
heal = postMitigationDamage × vamp%
```

**Life steal:**
- Works on basic attacks, attack-like on-hit abilities and most on-hit item effects.
- Works on damage explicitly tagged "applies life steal" at 100% effectiveness.
- Has no AoE penalty unless stated.
- Does not work on structures.

**Omnivamp:**
- Works on all damage types.
- 🆕 26.01: 100% effective against champions. 33% against minions and monsters from area, DoT and pet damage.
- 🆕 26.04: excludes Ignite and Smite.
- ⚠️ The wiki writes the penalty as both "33%" and "33.3%".

**Physical vamp:** no current sources. It was removed from the HUD in V14.1.

**Stacking:**
- Vamp stacks additively.
- It does **not** benefit from HSP.
- Spirit Visage multiplies it: 10% becomes 12.5%.
- Grievous Wounds reduces vamp healing.

**Sources:**
- https://wiki.leagueoflegends.com/en-us/Ability_haste
- https://wiki.leagueoflegends.com/en-us/Tenacity
- https://wiki.leagueoflegends.com/en-us/Slow_resist
- https://wiki.leagueoflegends.com/en-us/Movement_speed
- https://wiki.leagueoflegends.com/en-us/Heal_and_shield_power
- https://wiki.leagueoflegends.com/en-us/Grievous_Wounds
- https://wiki.leagueoflegends.com/en-us/Omnivamp
- https://wiki.leagueoflegends.com/en-us/Life_steal
- https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/

---

## 5. Death and respawn timer (Summoner's Rift)

```
DeathTime = BRW(level) × (1 + TIF)

BRW (levels 1–18), seconds:
  10, 10, 12, 12, 14, 16, 20, 25, 28, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50, 52.5

TIF (Time Increase Factor), in percent; m = game time in minutes (fractional):
  m < 15        : 0
  15 ≤ m < 30   : ceil(2 × (m − 15)) × 0.425            (0.425% … 12.75%)
  30 ≤ m < 45   : 12.75 + ceil(2 × (m − 30)) × 0.30      (13.05% … 21.75%)
  45 ≤ m < 55   : 21.75 + ceil(2 × (m − 45)) × 1.45      (23.2% … 50.75%)
  hard cap      : TIF ≤ 50%

Max death timer = 52.5 × 1.5 = 78.75 s  (level 18, ≥ ~55 min)
```

TIF grows in steps every 30 seconds.

**Examples:**

```
Level 11 at 20:00 : TIF = ceil(10) × 0.425 = 4.25%          → 35 × 1.0425 = 36.49 s
Level 18 at 35:00 : TIF = 12.75 + ceil(10) × 0.30 = 15.75%   → 52.5 × 1.1575 = 60.77 s
```

**Howling Abyss (ARAM)** uses level only: 11, 13, 15, …, 40 s.

⚠️ **Open items:**
- The wiki gives **no BRW for levels 19 and 20**. Those levels have been reachable through the top-lane quest since 26.01. In-game testing is needed.
- No Summoner's Rift death-timer change was found in the 2025–2026 notes I checked. Swiftplay timers are reduced, but the exact values were not found.
- The BRW table matches the 14.16 early-game increase. The wiki section has no "last updated" stamp.

**Source:** https://wiki.leagueoflegends.com/en-us/Death

---

## 6. Effective HP and regeneration

### 6.1 Effective HP

```
EHP_physical = HP × (1 + Armor_eff / 100)          (Armor_eff ≥ 0, after enemy pen)
EHP_magic    = HP × (1 + MR_eff / 100)
EHP with % damage reduction:  EHP = HP × (1 + R/100) / Π(1 − DR_i)
EHP with shields: add shield to HP (shields absorb post-mitigation damage, incl. true damage)

Mixed damage profile (fractions p + m + t = 1 physical / magic / true):
  EHP_mixed = HP / ( p × 100/(100+A) + m × 100/(100+M) + t )
```

**Examples:** a target with 2000 HP, 100 armor and 50 MR.
- EHP_physical = 4000.
- EHP_magic = 3000.
- With a 60/40 physical/magic mix: `2000 / (0.6 × 0.5 + 0.4 × 0.6667) = 2000 / 0.5667 = 3529`.

The wiki's itemization equilibrium lines are old guidance, from Season 2016:
- Health = 7.5 × (armor + 100)
- Health = 6.75 × (MR + 100)

### 6.2 Health and mana regeneration

```
Stat is per 5 s (HP5 / MP5); HUD shows per second = HP5 / 5
Game files (and the engine) store per second: Jinx hpRegen 0.75 = 3.75 HP5, Doran's Shield 0.8 = 4 HP5
Regen ticks every 0.5 s → per tick = HP5 / 10
Base regen grows with the standard growth formula (§1.1)
Energy: 50 per 5 s base for all energy users
```

- Regeneration is **disabled at full health**.
- Regen stacks additively, both flat and percentage values.
- GW reduces health regen by 40%.
- HSP does **not** affect regen.
- **Example: Jinx at level 1** has `3.75 HP5 = 0.75 HP/s`, or 0.375 per 0.5 s tick.
- ⚠️ **% base health regen** items include Warmog's, Spirit Visage and Heartsteel (+100%), and Bloodsong and Runic Compass (+75%). The wiki does **not** give the exact formula. The usual reading is `bonus HP5 = % × base HP5 (level-scaled)`, but this is **not verified**.

**Sources:**
- https://wiki.leagueoflegends.com/en-us/Armor
- https://wiki.leagueoflegends.com/en-us/Magic_resistance
- https://wiki.leagueoflegends.com/en-us/Health_regeneration
- https://wiki.leagueoflegends.com/en-us/Champion_statistic

---

## 7. Open questions and caveats

1. ~~Damage-dealt modifiers additive (V26.09)~~: ✔ confirmed in the Practice Tool (§3.4).
2. **Flat resistance reduction: proportional split or bonus-first?** The wiki pages contradict each other, so keep it configurable.
3. **BRW for levels 19–20** and **Swiftplay death timers** are unknown.
4. **Crit pseudo-random distribution:** the exact constants were not extracted. Use expected values.
5. **Per-champion crit and ability values** churn every patch. Pull them from data and do not hardcode them from §3.7.

