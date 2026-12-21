# Effect cards

A hand-written description of effect **logic** that is not in the game files: item passives, runes, shards, champion passives. **A card takes its numbers from the data** (`dataValues` and the source's formulas), so after a patch we only change it when Riot changes how the effect works. After every patch `npm test` checks that all names used in the cards are still in the data.

One card = one file: `items/<id>-<name>.json`, `runes/<id>-<name>.json`, `champions/<Alias>.json`. The engine applies them in `engine/src/build.ts`, and the expression format is described in `engine/src/effects.ts`.

A card has up to three parts:
- `effects`: changes to the **stat sheet** (`engine/src/build.ts`);
- `procs`: reactions to combat events, e.g. on-hit damage, burns, stacks (combat engine, `engine/src/combat/procs.ts`);
- `amps`: damage amplifiers in combat.

What a card deliberately leaves out (e.g. healing) is listed in `notModeled`; the page and the combat reports show it under "Notes".

## Example

```json
{
  "source": "item:3124",
  "controls": [{"id": "stacks", "type": "number", "label": "Stacks (attacks within 4 s)", "default": 0, "max": {"data": "MaxStacks"}}],
  "effects": [
    {
      "name": "Seething Strike: AS",
      "mode": "flat",
      "stat": "attackSpeed",
      "value": {"mul": [{"data": "AttackSpeedPerStack"}, {"var": "stacks"}]},
      "basis": "tooltip"
    }
  ],
  "notModeled": ["on-hit damage (combat engine)"]
}
```

## Fields

| Field | Meaning |
|---|---|
| `source` | `item:<id>`, `rune:<id>`, `champion:<Alias>`, `summoner:<id>` (summoner spell, `data/normalized/pbe/summoners.json`; its cooldown is the dataValue `Cooldown`) or `misc:<id>` (buffs and objectives, `effects/misc/`; active through `BuildInput.misc`; the role quest card `misc:quest-mid` through `BuildInput.quest`) |
| `name`, `data` | misc cards only: display name and the values the card's `{"data": …}` reads. The game files do not have them, so they are written by hand from the wiki or patch notes; `basis` says which |
| `spell` | champion cards only: the ability (`P`, `Q`…) that `data` and `calc` are read from. An effect from an ability at rank 0 is inactive. |
| `controls` | effect state set on the page: `toggle` (on/off) or `number` (stacks, charged mana) with `max` and `step`. **Default state is as in Practice Tool right after buying: full HP, out of combat, 0 stacks.** `"combat": true` marks combat state (built during the fight: Conqueror stacks, Energized charge); without it a control is game state (Tear, Mejai). A fight starts from the control's value in `state` (or its `default`: Dead Man's Plate starts with full Momentum), so it can start pre-stacked (`docs/UI_LISTS.md` §1.5). Page only: `uiDefault` (game state default when not max, D2/L2: Dark Harvest 10) and `combatMax` (value in the in-combat stats view when not max/on: Jinx rockets off). `"assume": true` (with `combat`): a condition the simulation cannot know (Unflinching under CC, Revitalize below 40% HP); the fight column shows it as a checkbox, the same for the whole fight, off by default |
| `effects[].mode` | how the effect changes stats, see below |
| `effects[].stat` | a stat or a list of stats (names as in `data/normalized/pbe/meta.json` → `itemStatFields`, plus `basicHaste`, `ultimateHaste`, `attackRange`, `itemHaste`, `summonerHaste`, `missingManaRestore`, `moveSpeedMultiplier` (multiplicative move speed: multiplies the other bonuses and each other, Mercurial Scimitar), `damageDelayed` (the share of physical and magic damage taken that comes over 3 s instead: Death's Dance; survivability shows what is still stored), `size` (increased size, shown only: Heartsteel's Goliath, Elixir of Iron), `immobilizeHaste` (ability haste for abilities whose kit hits immobilize: Imperial Mandate), `energizedRange` (attack range of an Energized attack: Rapid Firecannon), `enemyAttackSpeed` (the attacking target's attack speed, a negative fraction: Frozen Heart; survivability's enemy attacks), `critDamageTaken` (damage taken from critical strikes, a negative fraction: Randuin's Omen), `shieldDamage` (more damage to the target's shield: Serpent's Fang; the extra is a part of its source), `damageReduction` (less damage from champions before resistances, multiplicative: Celestial Opposition; survivability's target), `attackDamageReduction` (less damage from the target's attacks after resistances, multiplicative: Plating), `attackBlock` (flat less per attack after resistances, at most 20% of it: Warden's Mail), `manaHealInstead` (HP a second while the champion cannot gain mana, full or none: Doran's Ring); variable `questJungle` (1 with the completed Jungle quest: the companion fully grown, Primal Smite); `{"stat": "moveSpeed"}` in an effect is the total move speed so far, with soft caps (Swiftmarch)) |
| `effects[].value` | value (an expression) |
| `effects[].when` | condition: a toggle id or `{"atLeast": [a, b]}` |
| `effects[].basis` | **how we know it works this way**: `tooltip`, `wiki`, `test …` (required) |
| `effects[].note` | an open question (❓), shown on the page; an unverified rule gets an ID from `verification/ASSUMPTIONS.md` (`❓ A<n>`) |
| `procs`, `amps` | combat, see [Combat: procs and amplifiers](#combat-procs-and-amplifiers) |
| `values` | page only: the Effect Values to show, instead of those read from procs and amplifiers: `{"label", "value" or "range": [min, max], "unit", "note"}`; units `magic`, `physical`, `true`, `adaptive`, `heal`, `shield`, `s`, `%` (fraction × 100), `force` (adaptive force: AP, or 60% as AD), or a stat's short name (`armor`, `MR`, `HP`). A card with only `values` (Guardian) shows them and does nothing in combat |
| `transform` | page only: `{"into": 3040, "control": "charged"}`: the item becomes another one in its slot when the control reaches its max (Archangel's Staff into Seraph's Embrace at 360 charged mana); picking the item into a slot starts the control from 0; the item it becomes is listed in the item picker |
| `levelUp` | a control id: while it is at its max the champion gains a level, up to the cap (18, 20 with the Top quest): Rod of Ages at 10 stacks (📖 wiki); the page shows it next to the level |
| `secondTarget` | `true` allows effects to use another enemy in the combo. With only one target, the simulation adds one nearby copy for item effects. Its damage counts toward `targetDamage.all` |
| `notModeled` | what the card deliberately does not compute |

## Calculation order (`mode`)

| Phase | `mode` | Effect | Example |
|---|---|---|---|
| 1 | `flat` | + value to the stat's bonus | Rageblade stacks, shards |
| 2 | `adaptive` | adaptive force: AD = `ad` (default 0.6 × value) or AP = `ap` (default value). Type: bonus AD > AP → AD, AP > AD → AP, tie → the champion's type from the data | Adaptive Force, Conqueror |
| 3 | `convert` | + value computed from other stats; conversions do not see each other | AP from mana (Seraph), AP from HP (Riftmaker) |
| 4 | `amplify` / `amplifyBonus` | + percent of the total or bonus stat; multiple amplifiers add up | Rabadon +30% AP, Jak'Sho +30% bonus resists |
| – | `feedback` | + percent of the stat's total (without this effect's own share), with `value` read from the finished sheet. All phases repeat until the numbers stop moving, as the game does | Ryze: mana from AP, next to Seraph's AP from mana and Rabadon's |
| 5 | `asMultiplier` / `asCap` | multiplier of total AS (does not count toward bonus AS) and AS cap | Jinx's Get Excited!, Hail of Blades |

Then the engine computes derived values:
- MS with soft caps;
- regeneration (percent of base + flat);
- tenacity and slow resist (multiplicatively: 1 − Π(1 − x));
- the 100% crit cap.

## Expressions

| Expression | Value |
|---|---|
| `3`, `0.01` | a number |
| `{"data": "APAmp"}` | the source's `dataValues` (for abilities: the value at the current rank; for items also `Effect<n>Amount`, the old system of elixirs; for misc cards: the card's `data`) |
| `{"calc": "BonusAPCalc"}` | the source's formula evaluated on the current sheet |
| `{"var": "stacks"}` | a card control or a built-in variable: `level`, `ranged` (0/1), `itemStatTypes` (number of distinct stats from items), `minute` (game time, `BuildInput.minute`), `inCombat` (1 in a fight and in the page's in-combat stats view: out-of-combat effects such as Relentless Hunter use `{"atLeast": [0, {"var": "inCombat"}]}`) |
| `{"stat": "mana", "part": "bonus"}` | a stat from the sheet: `total` (default), `base`, `bonus`, `items` (sum from items only), `own` (what this card adds to it; for `moveSpeed` the speed with its bonuses minus without them, soft caps included: Celerity) |
| `{"add": [...]}`, `{"mul": [...]}`, `{"div": [a, b]}`, `{"min": [...]}`, `{"max": [...]}`, `{"floor": x}` | operations |
| `{"ranged": [melee, ranged]}` | value depending on the champion's range type |
| `{"byLevel": [lvl1, lvl18]}` | linear with anchors at 1 and 18, extended to 20 for Top |
| `{"curve":{"input":x,"start":a,"step":d,"values":[...]}}` | equally spaced samples, linear interpolation, clamped outside the sample range |

## Combat: procs and amplifiers

A proc reacts to a **trigger point** the engine announces, checks its **conditions** and runs its **actions**:

```json
{
  "name": "Spellblade",
  "on": "hit",
  "when": [{"armed": "spellblade"}],
  "cooldown": {"data": "SpellbladeCooldown"},
  "cooldownKey": "spellblade",
  "do": [{"consume": "spellblade"}, {"damage": {"calc": "SpellbladeDamage"}, "damageType": "physical", "onHit": true}],
  "basis": "tooltip"
}
```

**Order.** Sources react in build order (champion, items in slot order, runes), procs in card order.

**Cause chains.** Everything a proc does (damage, scheduled hits, DoT ticks, triggers it announces) remembers the chain of sources that led to it (`DamageEvent.cause`, e.g. `rune:8369 → item:4633`: Riftmaker's % of First Strike's damage). A source never reacts to a chain it is already in: it never reacts to its own damage, and two effects cannot feed each other forever. A chain longer than `MAX_CHAIN` (8) stops the simulation with an error (a card or script bug). Exceptions found in tests go in the card (`notCausedBy`).

**Targets.** A fight can have several targets (scenario `targets`, the first is the primary one); each has its own HP, CC and `onTarget` stacks. Basic attacks and single-target abilities hit the primary target; area abilities hit the first n (kit param `targets`). A proc acts on the target of its trigger: its damage, DoT (one burn per target) and debuff stacks go there, and its CC and HP checks look there. Its cooldown and counters belong to the champion unless the card says per target (`cooldownPerTarget`, `every` + `perTarget`). When the primary target dies the fight ends (D3, `SimOptions.endOnKill`); a dead secondary target takes no more damage.

**Lane minions.** `targets` on a proc or an amplifier says which enemies it works on: `"champions"` (not on lane minions), `"minions"` (only on them: Doran's Ring's 5 bonus damage, Statikk Shiv's 90) or `"all"`. Without the field, rune effects are `"champions"` and everything else is `"all"`. Only targets created with `minion` (the Lane view) are told apart: the dummy and champion targets behave as before, and a `"minions"` effect never fires on them. Mark an item effect `"champions"` when its tooltip names champions.

**Trigger points** (`on`):

| Point | When |
|---|---|
| `start` | start of the fight |
| `cast` | an ability cast ends (and each recast, e.g. every shot of Xerath's R) |
| `attack` | a basic attack's windup ends (on-attack) |
| `hit` | a basic attack hits (on-hit); procs see the target's HP from before the attack |
| `beforeDamage` | a damage instance is about to be dealt (tags and slot known, nothing taken yet): what lands first and changes it (Voltaic's Galvanize: Firmament's lethality and damage before the ability hit, 📖 wiki); announced only when some card listens |
| `damage` | any damage instance was dealt (tags say what it was) |
| `cc` | crowd control was applied to a target (condition `cc` says which type or group); variable `ccDuration` |
| `takedown` | a champion target's HP reached 0 from the champion's damage (Jinx's Get Excited!); the target stays in the fight |
| `active` | the item's active was used (timeline `{"do": "active", "item": 3146}`); only that item reacts, and the active waits for the proc's `cooldown`. With the scenario's `autoActives` every active of the build is used when ready and in range, without a timeline entry ([rules](../mechanics/auto_actives.md)) |
| `summoner` | a summoner spell was cast (after its own `active`); every card hears it; variable `summonerCooldown` (its cooldown after summoner haste; Teleport: Infinity): Nimbus Cloak, Crimson Lucidity |
| `beforeMitigation` | incoming champion damage before damage reduction, including the first hit (Celestial Opposition) |
| `beforeHurt` | projected HP after current blocks and shields, before HP loss. Lifeline shields and bonus HP protect this hit |
| `hurt` | the champion lost HP to damage (survivability: the target's damage stream); damage fully blocked or absorbed by shields does not count (wiki: Bone Plating, Second Wind); procs see its HP after it (Lifeline, Guardian, Second Wind) |
| `shielded` | a new shield on the champion; variables `shieldGained` and `shieldDuration` (Shield Bash) |
| `dash` | the champion dashed, blinked or teleported: kits call `sim.moved(kind)` for their dashes and blinks (Katarina's E), cards use the action `moved` (Flash, Hextech Rocketbelt); Sudden Impact |
| `manaSpent` | the champion paid mana for an ability (a cast, Jinx's rocket attack); variable `manaCost` (Rod of Ages) |
| `allyHealed` | a heal or shield landed on the ally (cards with `target` ally or both; with the fight's checkbox "Your abilities heal or shield an ally", also each Q/W/E/R cast, with no amount); variables `allyHeal`, `allyShield` (the amount; 0 for the other kind), `shieldDuration` (Staff of Flowing Water, Ardent Censer, Echoes of Helia, Moonstone, Dream Maker). A80 confirms Locket and Redemption activate Staff for both characters (other pairs modeled by analogy) |
| `overheal` | a heal on the champion went over max HP; condition `healKind` says which. Bloodthirster uses `lifeSteal`. Lifebloom Crown accepts `lifeSteal`, `omnivamp` and `drain`, variable `overheal` how much |

**Damage tags** are Riot's (wiki: Damage → Tags; `DAMAGE_TAGS` in `engine/src/effects.ts`): `BasicAttack`, `ActiveSpell`, `AOE`, `Periodic`, `Proc`, `Item`, `OnHit`, `Pet`. What the engine gives by default:

| Damage | Tags |
|---|---|
| basic attack | `BasicAttack` (an `attack` and `hit` trigger carry it too) |
| champion ability | `ActiveSpell` + what the kit adds (`AOE`, `Periodic`); the slot (Q/W/E/R) is a field, not a tag |
| card damage | `Proc`, + `Item` for items, + `OnHit` when `onHit`, + the action's own `tags` (exceptions from the wiki or tests: Aftershock, Unending Despair, Zaz'Zak `["ActiveSpell"]`) |
| card DoT tick | `Proc`, `Periodic`, + `Item` for items |
| item active | `ActiveSpell`, `Item` (✔ actives trigger "ability damage" effects) |

**Damage classes** (condition `damageClass`; defined once in `DAMAGE_CLASSES`): `ability` (ActiveSpell: any ability, items included; Liandry, Luden's, comet…), `championAbility` (ActiveSpell, not Item, not Proc: Shojin, Muramana, Horizon Focus), `basic` (BasicAttack), `attackOrAbility` (Electrocute, First Strike, Eclipse), `nonProc` (Cheap Shot, Dark Harvest). A card names a class instead of listing tags; a different rule for one card goes in that card, with a note.

**CC types** (`CC_TYPES`; wiki: Types of Crowd Control): airborne, charm, flee, root, sleep, stasis, stun, suppression, suspension, taunt, blind, disarm, ground, nearsight, polymorph, silence, slow, cripple. Groups: `immobilize` (the first ten: Imperial Mandate, Aftershock), `moveImpair` (immobilize + ground, slow: Approach Velocity), `impair` (immobilize + blind, disarm, ground, nearsight, polymorph, silence, slow; not cripple: Cheap Shot). Kits apply a hit's CC before its damage (`sim.applyCC`).

**Conditions** (`when`, all must hold):

| Condition | True when |
|---|---|
| `{"damageClass": "ability"}` | the damage is in this class (see above) |
| `{"tag": "AOE"}`, `{"anyTag": [...]}`, `{"notTag": "Periodic"}` | the trigger has (not) the damage tag |
| `{"repeat": false}` | the on-hit is not an extra one (Rageblade's); `true`: only the extra one |
| `{"notCausedBy": "item:4633"}` | the trigger does not come from that source's effect, directly or further down the chain |
| `{"damageType": "magic"}` or a list | type of the damage |
| `{"slot": "R"}`, `{"slot": ["Q", "W", "E", "R"]}` | ability slot of the trigger (`P`: passive), or one of a list |
| `{"armed": id}`, `{"notArmed": id}` | an empowerment is armed (see `arm`) |
| `{"cooldownReady": key}`, `{"onCooldown": key}` | state of an internal cooldown; `{"cooldownReadyOnTarget": key}`: a per-target one (`cooldownPerTarget`) on the trigger's target (Sundered Sky) |
| `{"stacksAtLeast": [id, n]}` | the card's stacks |
| `{"targetHpBelow": x}`, `{"targetHpAbove": x}` | target HP as a fraction of max |
| `{"cc": "immobilize"}` | the `cc` trigger's CC is this type or in this group |
| `{"targetHasCC": "impair"}` | the target has CC of this type or group; CC the same cast or attack applied in this tick does not count (📖 wiki Cheap Shot; ✔ Xerath E) |
| `{"appliesCC": "immobilize"}` | this hit applies such CC (its cast or attack applied it in this tick: Imperial Mandate) |
| `{"distanceAtLeast": x}`, `{"ranged": true}`, `{"atLeast": [a, b]}` | distance, range type, any comparison |
| `{"recentDamage": [window, fraction]}` | the trigger's champion target took at least this fraction of its max HP within the last `window` s (Stormraider's Surge) |
| `{"hpBelow": f}`, `{"hpAbove": f}` | the champion's HP is below / above this fraction of its max HP (Lifeline: below 30%; Immortal Path's damage: above half) |
| `{"takenWithin": [window, amount]}` | the champion took at least this much damage (after resistances) within the last `window` s (Guardian) |
| `{"notHurtFor": [s, "magic"]}` | the champion took no damage (of this type) for s seconds |
| `{"healKind": "lifeSteal"}` | the `overheal` trigger's heal was of this kind (lifeSteal, omnivamp, drain, heal, regen) |
| `{"every": 3, "id": "hits", "window": 3, "distinct": true}` | every n-th trigger within `window` s (sliding; `"from": "first"`: from the first counted hit, Electrocute; `"from": "last"`: each hit restarts the timer, Press the Attack); `distinct`: one count per attack or cast; `perTarget`: a count on each target (hits "on the same champion"); `label`: the name of its timeline dots (default: the card's name) |
| `{"oncePerCast": id}` | only the first time per attack or cast (shared by procs with the same id) |
| `{"or": [[…], […]]}` | holds if every condition of any one group holds (Horizon Focus: stacked, or this ability hit from 600+) |
| `{"marked": id}` | the trigger's attack or cast was marked (action `mark`); `energized`: an Energized attack |

A burn that any damage starts and refreshes (a `dot` proc on `damage` with no `when` and no `cooldown`: Immolate, the Elder Dragon's burn) never reacts to its own ticks. An aura among them (`within`: Immolate) also ignores the ticks of another such burn, so two of them cannot keep each other burning after the fight.

`cooldown` is an internal cooldown that starts when the proc fires. Item cooldowns (passives and actives) are shortened by item haste and summoner spells by summoner haste (stats `itemHaste`, `summonerHaste`; 📖 wiki Haste, A71); `"static": true` keeps a hit limit as it is (Black Cleaver). `cooldownKey` shares it between sources (Unique passives: `spellblade`). `"cooldownPerTarget": true`: a separate cooldown on each target (Heartsteel). `"takesProcScale": true`: the proc's damage is scaled by the triggering hit's `procScale` (Katarina R bug: the effects the wiki lists, ✔ K7; runes are not, ✔ K10).

**Actions** (`do`, in order):

| Action | Effect |
|---|---|
| `{"damage": x, "damageType": "magic", "onHit": true, "delay": 1}` | a damage instance (`adaptive` allowed); `onHit` scales it by on-hit effectiveness; `"drain": f` heals the champion f × the damage dealt (Unending Despair, Fatetaker). For a separate self-heal use `{"heal": x, "healKind": "drain"}` (Conqueror) or `sim.drain(source, label, amount)` in a champion kit. [Classification and PBE notes](../mechanics/items_runes.md#lifebloom-crown-i-drain); `"lifeSteal": true`: life steal applies to it (Ravenous Hydra) |
| `{"dot": id, "perSecond": x, "duration": 3, "tick": 0.5, "damageType": "magic"}` | damage over time; a new application while it burns extends it, the tick rhythm stays. `firstTick` sets the initial delay in seconds (0 for an immediate tick, default min(0.1, tick)) |
| `{"stacks": id, "add": 1, "max": 4, "duration": 4, "policy": "refresh", "control": "stacks"}` | stacks (`refresh`: one shared timer, `independent`: one per stack; negative `add` removes); `control` keeps a card control equal to the count, so `effects` (stats) follow the fight; `"decay": true` lowers that control evenly to 0 over the duration in 0.25 s steps (Stridebreaker). With `"decay": "strongest"`, overlapping activations from different procs decay separately and the largest current bonus wins (Nimbus Cloak); `"hits": n, "interval": s, "delay": s` adds them over time (Jak'Sho: a stack a second); a duration of 3600 or more lasts to the end of the fight. Give the stacks another id than the control if `values` read the control (the stack count shadows it there) |
| `{"stacks": id, ..., "onTarget": true, "reduce": {"mrPercent": x}}` | a debuff on the trigger's target; `reduce` lowers its resistances per stack (`armorPercent`, `mrPercent`, `armorFlat`, `mrFlat`) |
| `{"arm": id, "window": 10, "value": x}`, `{"consume": id}` | a "next attack" empowerment; ids are shared by all cards; `value` is kept with it and read as `{"var": id}` while armed (Shield Bash: the shield; deal the damage before `consume`) |
| `{"moved": "blink", "toward": 400, "chargesEnergized": true}` | Announces a dash event. Optional `toward` closes the gap. `chargesEnergized` grants charge for the actual displacement, verified for Flash (M2). |
| `{"block": x, "count": 3, "duration": 1.5}` | the next `count` damage instances the champion takes within `duration` s are each lowered by x, after resistances, true damage too (Bone Plating); shown with the shields |
| `{"mark": id}` | marks the current attack or cast (condition `marked`) |
| `{"addToControl": id, "value": x, "max": m}` | raises a card control for good (Yun Tal's crit, Grasp's HP); the stat sheet follows |
| `{"allyBuff": "text"}` | an effect on the ally (Ardent Censer's attack speed, Shurelya's move speed): a dot on the item's timeline row and a count in survivability's Ally section; the ally deals and takes no damage, so it changes no number |
| `{"mana": x}` | restores mana |
| `{"damage": x, "other": true}` | Tiamat's Cleave and Crescent hit the first nearby enemy, or the primary when triggered on another target. Use `secondTarget` for the one-target fallback |
| `{"regen": x, "duration": s}` | regeneration over s seconds, evaluated at current HP every 0.5 s. Another hit extends the effect. Healing received applies |
| `{"heal": x, "delay": s, "target": "ally"}` | `"hits": n, "interval": s`: n heals of x (a heal over time, Defy); the champion heals (Grasp, Conqueror), or an ally (`target`: `ally` or `both`: Redemption, Mikael's). `raw`: no heal and shield power or heal amplifiers again (a share of another heal: Moonstone's chain). Heal and shield power adds a part for each of its sources, healing received (Spirit Visage, stat `healingReceived`: each source multiplies the others, 📖 wiki; `shieldReceived` the same) and Grievous Wounds too; the champion's heal stops at max HP (overheal). Life steal (basic and on-hit damage), omnivamp (all damage) and health regen come from the stats by themselves, split between the sources that give them |
| `{"shield": x, "duration": s, "decay": true, "against": "magic", "cap": y, "target": "both"}` | a shield on the champion (or an ally); `duration` default: the rest of the fight; `decay`: shrinks to 0 over it; `against`: blocks only that damage type (Maw); `cap`: an open shield of the same source grows instead, up to y (Bloodthirster); `raw`: as for heals. Heal and shield power and shields received (stat `shieldReceived`) add parts |
| `{"cc": "slow", "duration": x, "delay": s}` | crowd control on the target (Exhaust, Stridebreaker after its cast time). Announces `cc` on arrival. Optional `lifetime` in seconds prevents a hit if `delay >= lifetime` (Gravescourge) |
| `{"claimCooldown": procName, "for": s}` | puts another proc of the card on its internal cooldown (Heartsteel not charged at the fight start) |
| `{"resetAttack": true}` | the next basic attack can start at once (Titanic Hydra, Rocketbelt) |
| `{"clear": id}` | removes the card's stacks |
| `{"cooldownReduce": x, "key": k}`, `{"cooldownReduceBy": s, "key": k}` | lowers a remaining internal cooldown by a fraction (Arcane Comet) or by seconds (Scout's Slingshot) |
| `{"abilityCooldownReduce": x, "slot": "R"}` | lowers the remaining cooldown of the champion's ability (or a list of slots) by a fraction (Axiom Arcanist, Transcendence) |
| `{"script": name}` | special logic in code: `engine/src/combat/scripts/` |

**Timeline marks.** Damage is a line (a short one for a damage-over-time tick; `"strongAfter": s` on a `dot` marks ticks from that many seconds of burning as empowered, drawn full height: Deathfire Touch). A proc draws a big dot when it fires, unless all it does shows by itself (damage, a heal, a script, or stacks with `timeline`); `"mark": "dot"` or `"none"` on the proc decides instead. On a `stacks` action, `"timeline": "stack"` marks each stack gained with a small dot and the maximum with a big one (Conqueror, Lethal Tempo), `"timeline": "buff"` draws a bar while there are stacks (`label`: First Strike, Hail of Blades, Aftershock's resists). Hits counted by `every` are small dots (Electrocute 1/3, 2/3). Heals are green lines.

**Amplifiers** (`amps`): `{"name", "value", "when", "bucket", "basis"}`. `additive` (default) amplifiers add up into one multiplier; each `multiplicative` one multiplies on top (Abyssal Mask, Shadowflame). The report attributes each amplifier's extra damage to its source. With `"to": ["heal", "shield"]` it makes the champion's heals on allies and its shields stronger instead of damage, added to heal and shield power (Axiom Arcanist on the ultimate, additive model A73); a kit's heal from `champion:<Alias>:R` has slot R. `"timeline": "buff"` draws a bar on the timeline from the first damage it makes stronger (Shadowflame's crit below 40% HP).

**Variables in combat expressions** (besides controls and the card's stack ids): `combatTime` (s since the first damage to a champion), `distance`, `effectiveness`, `targetMaxHp`, `targetHp`, `targetHpPercent`, `targetMissingHpPercent` (target HP before the triggering hit), `targetHpAfter`, `targetHpAfterPercent` (after it), `targetBonusHp`, `attackWindup`, `damageDealt`, `damageRaw` (the triggering damage), `dotElapsed` (s since the burn started), `critChance` and `critMult` (crit as basic attacks use it: average, never or always); the champion's own HP: `hp`, `maxHp`, `bonusHp`, `hpPercent`, `hpMissing` (fraction), `missingHp`; on `hurt`: `damageTaken` (after resistances) and `damageTakenRaw` (before); `mana` (now); on `manaSpent`: `manaCost`; on `damage`: `shieldExtra` (the extra damage the target's shield took, Serpent's Fang); on `allyHealed`: `allyHeal`, `allyShield`; on `overheal`: `overheal`; on `cc`: `ccDuration`; on `summoner`: `summonerCooldown`; `ultimateCooldown` (the ultimate's full cooldown at its rank and haste: Axiom Arc). Stat effects (not only procs) can read `hpMissing` too (in 1% steps): Overlord's Bloodmail, Immortal Path, Revitalize.

**Champion kits: hit classification.** A kit (`engine/src/combat/kits/<Alias>.ts`) declares every damaging hit of its abilities in `hits`, from the wiki's "Damage classification" and Notes, and the kit code calls `sim.hit(id, label, damage, { target, cc })`:

```ts
hits: {
  E: { damageType: 'magic', cc: 'stun', basis: '📖 wiki: Ability damage, magic' },
  W: { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, onAttack: true, basis: '📖 wiki: basic damage, also tagged as spell damage' },
}
```

| Field | Meaning |
|---|---|
| `damageType` | physical, magic, true, adaptive |
| `tags` | damage tags besides ActiveSpell: `AOE` (wiki "Area damage"), `Periodic`, `BasicAttack` ("deals basic damage") |
| `spell: false` | not tagged as spell damage (no ActiveSpell) |
| `onHit` | applies on-hit effects at this effectiveness (announces `hit`) |
| `onAttack` | triggers on-attack effects (announces `attack` before the damage) |
| `cc` | CC the hit applies, before its damage; the kit passes the duration |
| `procScale` | the damage of effects with `"takesProcScale": true` reacting to this hit (DoTs too) is scaled by this: Katarina R 0.25 (✔ K7). On-hit damage follows `onHit` instead |

The id is the slot (`Q`), or `slot:name` for another hit of the same ability (`Q:empowered`). `npm test` checks every kit's classification. Rank-dependent values (Katarina R's `OnHitRatio`) are passed in the call: `sim.hit(id, label, damage, { onHit, procScale })`.

**Standard projectiles.** Use [projectile](../engine/src/combat/abilities.ts) for a single hit on the primary target with mana paid at cast start and cooldown starting on release. The helper records the launch distance, uses a constant missile speed and evaluates damage on impact. See [Xerath E](../engine/src/combat/kits/Xerath.ts) for distance-dependent CC and [Jinx W](../engine/src/combat/kits/Jinx.ts) for a dynamic cast time. Declare CC type, on-hit and on-attack independently in `Kit.hits`. In this path both proc events occur at impact. Check the timing against a miss and a long-range hit before applying this model to a new spell. Channels, accelerating missiles and different cooldown rules still need custom actions.

**Changed basic attacks.** A kit can replace the `AA` action and call `sim.basicAttack({ ... })` with another windup% (`windupPercent`), missile speed, range, an AD multiplier (`damageMult`), and callbacks at launch (`onLaunch`: costs, stacks) and after the primary hit (`onImpact(raw)`: splash on other targets). Jinx's rockets use all of them. Kit state that cards read (Rev'd up stacks, rockets) goes through `sim.setState(card, control, value)`.

**Shared mechanics in scripts:** `energize` (Energized items: attacks build the charge, the fight starts charged), `repeatOnHit` (Rageblade, Dusk and Dawn), `reduceAbilityCooldowns` (Navori: `fraction` of what is left; Katarina's Voracity: `seconds`; `slots`), `stormsurge`, `runaan` (Wind's Fury: one bolt per nearby enemy up to the formula limit, applying on-hit effects to each), `soulSiphon` (Echoes of Helia: `rate` of the damage to champions before resistances as charges up to `max`, all healed to the ally on `allyHealed` from `min`; control `full`: full at the start), `perSecond` (a stack counter `counter` gaining one per second up to `max`, each marked on the timeline; running it again starts over; `control` follows the count: Grasp's charges, Titanborn).

## New card

1. Check the `dataValues` and formula names in `reports/pbe/items/*.md`, `runes.md` or `champions/<Alias>.md`.
2. Add the file and run `npm test` in `engine/`: the card test points out typos and missing names.
3. On the page (`npm run app`) check the stat breakdown; for procs, add the item to a scenario and run `npm run sim`.
