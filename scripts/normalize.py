"""Layer [B]: normalized data for the tool (engine in engine/).

Input: raw CommunityDragon files in data/cdragon/<label>/ (fetch_data.py).
Output: data/normalized/<label>/
    meta.json          version, dictionaries (stats, formula part types), hash resolution stats
    items.json         Summoner's Rift items (ID < 10000; mode variants skipped)
    runes.json         runes, paths, slots
    champions.json     champion index (base stats, attack, ability list)
    champions/<alias>.json   full champion data: stats + abilities (all sub-spells)
    strings.json       only the strings needed for tooltips (EN) — key -> text
    unresolved.json    hashed names that could not be resolved

Rules (details: docs/DATA_MODEL.md):
- Numbers are not evaluated — formulas stay as trees; the engine evaluates them (engine/src/formula.ts).
- Hashed names {xxxxxxxx} are resolved (FNV-1a) from the @Name@ placeholders in tooltips.
- Ability value arrays: index = rank (index 0 = rank 0, usually unused).
- Mode overrides (DataValuesModeOverride: cherry=Arena etc.) are skipped — Summoner's Rift only.

Usage:  python scripts/normalize.py [pbe|live]   (default pbe)
"""
import json
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(__file__))
from lib.hashes import fnv1a32, StringTable  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LABEL = sys.argv[1] if len(sys.argv) > 1 else "pbe"
SRC = os.path.join(ROOT, "data", "cdragon", LABEL)
OUT = os.path.join(ROOT, "data", "normalized", LABEL)
HASH_RE = re.compile(r"^\{[0-9a-f]{8}\}$")

# ---------------------------------------------------------------- dictionaries

# mStat in formula parts -> stat name, with confidence (written to meta.json):
# "certain" = confirmed by a tooltip/screenshot; "probable" = inferred from
# formula names across many champions; "?" = to be verified.
STAT_ENUM = {
    0: ("ap", "certain"), 1: ("armor", "certain"), 2: ("ad", "certain"), 3: ("stat3", "?"),
    4: ("attackSpeed", "probable"), 5: ("stat5", "?"), 6: ("mr", "certain"),
    7: ("moveSpeed", "probable"), 8: ("critChance", "probable"),
    9: ("critDamage", "probable"), 10: ("abilityHaste", "probable"),
    11: ("stat11", "?"), 12: ("hp", "certain"), 13: ("stat13", "?"), 14: ("currentHp", "probable"),
    15: ("stat15", "?"), 16: ("missingHp", "?"), 17: ("stat17", "?"), 18: ("stat18", "?"),
    29: ("lethality", "probable"), 31: ("attackRange", "probable"),
}
STAT_FORMULA = {0: "total", 1: "base", 2: "bonus"}

# Item fields (m*Mod) -> stat. Percentage values stay as fractions (0.35 = 35%).
ITEM_STATS = {
    "mFlatHPPoolMod": "hp", "mFlatHPRegenMod": "hpRegen", "mPercentBaseHPRegenMod": "baseHpRegenPercent",
    "flatMPPoolMod": "mana", "flatMPRegenMod": "manaRegen", "percentBaseMPRegenMod": "baseManaRegenPercent",
    "mFlatPhysicalDamageMod": "ad", "mFlatMagicDamageMod": "ap",
    "mFlatArmorMod": "armor", "mFlatSpellBlockMod": "mr",
    "mPercentAttackSpeedMod": "attackSpeed", "mPercentMultiplicativeAttackSpeedMod": "attackSpeedMultiplicative",
    "mFlatCritChanceMod": "critChance", "mFlatCritDamageMod": "critDamage",
    "mFlatMovementSpeedMod": "moveSpeedFlat", "mPercentMovementSpeedMod": "moveSpeedPercent",
    "mAbilityHasteMod": "abilityHaste", "mPercentCooldownMod": "cooldownReductionLegacy",
    "PhysicalLethality": "lethality", "mFlatArmorPenetrationMod": "armorPenFlat",
    "mPercentArmorPenetrationMod": "armorPenPercent",
    "mFlatMagicPenetrationMod": "magicPenFlat", "mPercentMagicPenetrationMod": "magicPenPercent",
    "mPercentLifeStealMod": "lifeSteal", "PercentOmnivampMod": "omnivamp",
    "mPercentHealingAmountMod": "healShieldPower", "mPercentTenacityItemMod": "tenacity",
    "mPercentSlowResistMod": "slowResist", "mFlatAttackRangeMod": "attackRange",
}

# Formula part types whose real name is hashed -> working name (described in docs/DATA_MODEL.md).
TYPE_ALIASES = {
    "{e9a3c91d}": "GameCalculation",            # GameCalculation with an mRangedMultiplier field
    "{f3cbe7b2}": "CalculationReferencePart",   # mSpellCalculationKey: value of another formula
    "{ee18a47b}": "ByCharLevelInterpolationNamedPart",  # StartDataValue/EndDataValue
    "{0a0eddc9}": "PerRankValues",
}

# ---------------------------------------------------------------- helpers


def load(rel):
    with open(os.path.join(SRC, rel), encoding="utf-8") as f:
        return json.load(f)


def pretty(o, ind=0):
    """Indented JSON, but lists of numbers/strings on one line (more readable per-rank arrays)."""
    sp = " " * ind
    if isinstance(o, dict):
        if not o:
            return "{}"
        items = [f'{sp} {json.dumps(str(k), ensure_ascii=False)}: {pretty(v, ind + 1)}' for k, v in o.items()]
        return "{\n" + ",\n".join(items) + "\n" + sp + "}"
    if isinstance(o, list):
        if all(not isinstance(x, (dict, list)) for x in o):
            return json.dumps(o, ensure_ascii=False, separators=(", ", ": "))
        return "[\n" + ",\n".join(f"{sp} {pretty(x, ind + 1)}" for x in o) + "\n" + sp + "]"
    return json.dumps(o, ensure_ascii=False)


def dump(rel, obj):
    p = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(pretty(obj) + "\n")


def mod_value(v):
    """ModifiableFloat {'baseValue': x} or a plain number."""
    if isinstance(v, dict):
        return v.get("baseValue", 0.0)
    return v


def rnd(x):
    """Removes float32 noise (0.4000000059604645 -> 0.4)."""
    if isinstance(x, float):
        r = round(x, 6)
        return int(r) if r == int(r) and abs(r) < 1e15 else r
    return x


class Resolver:
    """Resolves hashed names {xxxxxxxx} using candidates taken from tooltips."""

    def __init__(self):
        self.known = {}
        self.unresolved = {}

    def add_candidates(self, names):
        for n in names:
            self.known.setdefault(fnv1a32(n), n)

    def name(self, s, where=""):
        if isinstance(s, str) and HASH_RE.match(s):
            n = self.known.get(s[1:-1])
            if n:
                return n
            self.unresolved.setdefault(s, where)
        return s

    def tree(self, o, where=""):
        """Copy of a formula tree with resolved key, reference and type names; numbers rounded."""
        if isinstance(o, dict):
            out = {}
            for k, v in o.items():
                k2 = self.name(k, where)
                if k == "__type":
                    out[k] = TYPE_ALIASES.get(v, v)
                elif k in ("mDataValue", "mSpellCalculationKey", "StartDataValue", "EndDataValue", "DataValue",
                           "mBuffName", "buffName"):
                    out[k2] = self.name(v, where)
                else:
                    out[k2] = self.tree(v, where)
            return out
        if isinstance(o, list):
            return [self.tree(v, where) for v in o]
        return rnd(o)


PLACEHOLDER_RE = re.compile(r"@([A-Za-z_][A-Za-z0-9_.]*)")


def candidate_names(strings):
    names = set()
    for txt in strings.values():
        if "@" in txt:
            for m in PLACEHOLDER_RE.findall(txt):
                base = m.split("*")[0].split(".")[0]
                names.add(base)
                # variants seen in the data: without the NL suffix / with a rank number
                names.add(re.sub(r"NL$", "", base))
    return names


# ---------------------------------------------------------------- items


def normalize_items(st, R, used):
    raw = load("game/items.cdtb.bin.json")
    client = {i["id"]: i for i in load("client/items.json")}
    by_path = {k: v for k, v in raw.items() if isinstance(v, dict) and v.get("__type") == "ItemData"}
    out = {}
    for path, v in by_path.items():
        iid = v.get("itemID")
        if iid is None or iid >= 10000:
            continue
        c = client.get(iid, {})
        td = (v.get("mItemDataClient") or {}).get("mTooltipData") or {}
        keys = td.get("mLocKeys") or {}
        stats, extra = {}, {}
        for k, x in v.items():
            if k in ITEM_STATS and isinstance(x, (int, float)):
                stats[ITEM_STATS[k]] = rnd(x)
        dv = {}
        for d in v.get("mDataValues") or []:
            dv[R.name(d.get("mName"), f"item {iid}")] = rnd(d.get("mValue", 0.0))
        calcs = {R.name(k, f"item {iid}"): R.tree(x, f"item {iid}") for k, x in (v.get("mItemCalculations") or {}).items()}
        tip_key = (v.get("mItemDataClient") or {}).get("mShopTooltip") or keys.get("keyTooltip")
        for key in (keys.get("keyName"), tip_key, keys.get("keyTooltip")):
            if key and st.get(key):
                used.add(key)
        out[str(iid)] = {
            "id": iid,
            "name": st.get(keys.get("keyName") or v.get("mDisplayName")) or c.get("name"),
            "price": {"total": c.get("priceTotal"), "combine": c.get("price", v.get("price"))},
            "inStore": bool((v.get("mItemDataAvailability") or {}).get("mInStore", c.get("inStore", False))),
            # the client shows the item in item sets: in practice = the Summoner's Rift shop (no Arena, no mode variants)
            "shopSR": bool(c.get("displayInItemSets")) and iid < 10000,
            "exclusiveGroups": [g for g in v.get("mItemGroups", []) if raw.get(g, {}).get("mMaxGroupOwnable") == 1],
            "requiredChampion": c.get("requiredChampion") or None,
            "epicness": v.get("epicness"),
            "from": [int(x.split("/")[-1]) for x in v.get("recipeItemLinks") or [] if x.split("/")[-1].isdigit()],
            "to": c.get("to", []),
            "specialRecipe": v.get("specialRecipe"),
            "requiredLevel": v.get("mRequiredLevel"),
            "categories": v.get("mCategories", []),
            "stats": stats,
            "dataValues": dv,
            "calculations": calcs,
            "effectAmount": [rnd(x) for x in v.get("mEffectAmount") or []],
            "tooltip": {"key": tip_key, "nameKey": keys.get("keyName"),
                        "statsList": [e.get("type") for e in ((td.get("mLists") or {}).get("Stats") or {}).get("Elements", [])]},
            "lastMajorChange": f"{v.get('LastMajorChangeMajorPatchVersion')}.{v.get('LastMajorChangeMinorPatchVersion')}"
            if v.get("LastMajorChangeMajorPatchVersion") else None,
            "icon": f"images/cdragon/{LABEL}/items/{iid}.png",
        }
    return out


# ---------------------------------------------------------------- runes


def normalize_runes(st, R, used):
    raw = load("game/perks.cdtb.bin.json")
    client = {p["id"]: p for p in load("client/perks.json")}
    styles = load("client/perkstyles.json")["styles"]
    perks = {}
    for path, v in raw.items():
        if not isinstance(v, dict) or v.get("__type") != "Perk":
            continue
        pid = v.get("mPerkId")
        sd = ((v.get("mScript") or {}).get("mSpellScriptData")) or {}
        dv = {R.name(k, f"perk {pid}"): rnd(x) for k, x in (sd.get("mEffectAmount") or {}).items()}
        calcs = {R.name(k, f"perk {pid}"): R.tree(x, f"perk {pid}") for k, x in (sd.get("mCalculations") or {}).items()}
        tip = v.get("mTooltipNameLocalizationKey") or ""
        long_key = v.get("mLongDescLocalizationKey")
        for key in (v.get("mDisplayNameLocalizationKey"), long_key, v.get("mShortDescLocalizationKey"), tip):
            if key and st.get(key):
                used.add(key)
        c = client.get(pid, {})
        perks[str(pid)] = {
            "id": pid,
            "name": st.get(v.get("mDisplayNameLocalizationKey")) or c.get("name") or v.get("mPerkName"),
            "internalName": v.get("mPerkName"),
            "dataValues": dv,
            "calculations": calcs,
            "tooltip": {"key": long_key, "shortKey": v.get("mShortDescLocalizationKey"), "nameKey": v.get("mDisplayNameLocalizationKey")},
            "script": (v.get("mScript") or {}).get("mSpellScriptName"),
            "lastMajorChange": v.get("mMajorChangePatchVersion"),
            "icon": c.get("iconPath"),
        }
    tree = []
    for s in styles:
        slots = [{"type": sl["type"], "label": sl.get("slotLabel"), "perks": list(sl["perks"])} for sl in s["slots"]]
        for style_id, slot_i, pos, pid in KEYSTONE_FIXES:
            if s["id"] == style_id and pid not in slots[slot_i]["perks"] and str(pid) in perks:
                slots[slot_i]["perks"].insert(pos, pid)
        tree.append({"id": s["id"], "name": s["name"], "slots": slots})
    return {"styles": tree, "perks": perks}


# Runes missing from the PBE tree by mistake (season-2027.md): Unsealed Spellbook was switched off on PBE because the
# client did not fit more than 4 keystones, a Riot dev said it returns in the next PBE update. Target order:
# Glacial Augment, Unsealed Spellbook, First Strike, Kleptomancy. (style id, slot index, position, perk id)
KEYSTONE_FIXES = [(8300, 0, 1, 8360)]


# ---------------------------------------------------------------- champions

CHAR_FIELDS = {
    "hp": ("baseHPModifiable", "hpPerLevelModifiable"),
    "hpRegen": ("baseStaticHPRegenModifiable", "hpRegenPerLevelModifiable"),
    "ad": ("baseDamageModifiable", "damagePerLevelModifiable"),
    "armor": ("baseArmorModifiable", "armorPerLevelModifiable"),
    "mr": ("baseMR", "mrPerLevel"),
}


def char_stats(cr):
    s = {}
    for k, (b, g) in CHAR_FIELDS.items():
        s[k] = {"base": rnd(mod_value(cr.get(b, 0.0))), "perLevel": rnd(mod_value(cr.get(g, 0.0)))}
    ar = cr.get("primaryAbilityResource") or {}
    # {726ee5cd} = resource base, {6216bf7b} = growth/level, {c4ab3550} = regen, {3a509002} = regen/level
    base_res = mod_value(ar.get("{726ee5cd}", 0.0))
    s["resource"] = {
        # arType: 0 = mana; other values still to be documented. No resource (e.g. Katarina) -> None
        "type": ar.get("arType", 0) if base_res else None,
        "base": rnd(mod_value(ar.get("{726ee5cd}", 0.0))), "perLevel": rnd(mod_value(ar.get("{6216bf7b}", 0.0))),
        "regen": rnd(mod_value(ar.get("{c4ab3550}", 0.0))), "regenPerLevel": rnd(mod_value(ar.get("{3a509002}", 0.0))),
    }
    s["moveSpeed"] = rnd(mod_value(cr.get("baseMoveSpeedModifiable", cr.get("baseMoveSpeed", 0.0))))
    s["attackRange"] = rnd(mod_value(cr.get("attackRangeModifiable", cr.get("attackRange", 0.0))))
    as_base = mod_value(cr.get("attackSpeedModifiable", cr.get("attackSpeed", 0.625)))
    s["attackSpeed"] = {
        "base": rnd(as_base),
        "ratio": rnd(mod_value(cr.get("attackSpeedRatioModifiable", cr.get("attackSpeedRatio", as_base)))),
        "perLevelPercent": rnd(mod_value(cr.get("attackSpeedPerLevelModifiable", cr.get("attackSpeedPerLevel", 0.0)))),
    }
    s["critDamageMultiplier"] = rnd(cr.get("critDamageMultiplier", 2.0))
    s["adaptiveApWeight"] = rnd(cr.get("mAdaptiveForceToAbilityPowerWeight", 0.0))
    return s


def attack_info(cr):
    def slot(a):
        return {k: rnd(a[k]) for k in ("mAttackCastTime", "mAttackTotalTime", "mAttackDelayCastOffsetPercent",
                                        "mAttackDelayCastOffsetPercentAttackSpeedRatio", "mAttackProbability",
                                        "mAttackName") if k in a}
    return {
        "basic": slot(cr.get("basicAttack") or {}),
        "extra": [slot(a) for a in cr.get("extraAttacks") or []],
        "crit": [slot(a) for a in cr.get("critAttacks") or []],
    }


SPELL_KEEP = ("mCastTime", "spellCastTime", "spellTotalTime", "castFrame", "mChannelDuration", "missileSpeed",
              "mCastType", "mCantCancelWhileWindingUp", "mCantCancelWhileChanneling", "mApplyAttackDamage",
              "mApplyAttackEffect", "mAmmoRechargeTime", "mMaxAmmo", "mAmmoUsed", "mLineWidth", "castConeDistance",
              "mAffectsTypeFlags", "mSpellTags", "mIsToggleSpell", "mDoesntBreakChannels", "mCanMoveWhileChanneling",
              "useAutoattackCastTime", "mTargetingTypeData", "mAnimationName", "mOverrideAttackTime")


def spell_record(name, so, st, R, used, alias):
    sp = so.get("mSpell") or {}
    where = f"{alias}.{name}"
    dv = {}
    for d in sp.get("DataValues") or sp.get("mDataValues") or []:
        nm = R.name(d.get("name") or d.get("mName"), where)
        dv[nm] = [rnd(x) for x in d.get("values") or d.get("mValues") or []]
    calcs = {R.name(k, where): R.tree(x, where) for k, x in (sp.get("mSpellCalculations") or {}).items()}
    tip = ((sp.get("mClientData") or {}).get("mTooltipData")) or {}
    keys = tip.get("mLocKeys") or {}
    tip_key = keys.get("keyTooltip")
    for key in (keys.get("keyName"), tip_key, keys.get("keySummary"), keys.get("keyCost")):
        if key and st.get(key):
            used.add(key)
    eff = []
    for e in sp.get("mEffectAmount") or []:
        eff.append([rnd(x) for x in e.get("value", [])] if isinstance(e, dict) else e)
    mana = (sp.get("manaValues") or {}).get("values") or sp.get("mana")
    rec = {
        "script": so.get("mScriptName") or name,
        "name": st.get(keys.get("keyName")),
        # The files keep cooldown and cost twice. The game and its tooltips use the newer "Cooldown" and
        # "manaValues" blocks; the legacy "cooldownTime" and "mana" arrays are often stale (Locke W, Mel,
        # Camille W, Kai'Sa W: checked against the game and the wiki on 2026-12-14).
        "cooldown": [rnd(x) for x in (sp.get("Cooldown") or {}).get("values") or sp.get("cooldownTime") or []],
        # NOTE: in the files "mana" has 6 entries starting at rank 1 (unlike cooldownTime and DataValues,
        # which have 7 entries with rank 0 first). We prepend 0 so that cost[rank] works everywhere.
        "cost": ([0] + [rnd(x) for x in mana]) if mana else [],
        "castRange": [rnd(x) for x in sp.get("castRange") or []],
        "castRadius": [rnd(x) for x in sp.get("castRadius") or []],
        "dataValues": dv,
        "calculations": calcs,
        "effectAmount": eff,
        "tooltip": {"key": tip_key, "nameKey": keys.get("keyName"), "costKey": keys.get("keyCost"),
                    "levelUp": [e.get("type") for e in ((tip.get("mLists") or {}).get("LevelUp") or {}).get("Elements", [])]},
    }
    for k in SPELL_KEEP:
        if k in sp:
            rec[k] = R.tree(sp[k], where)
    if sp.get("mMissileSpec"):
        mv = sp["mMissileSpec"].get("movementComponent") or {}
        rec["missile"] = {"type": mv.get("__type"), "speed": rnd(mv.get("mSpeed")), "travelTime": rnd(mv.get("mTravelTime")),
                          "width": rnd(sp["mMissileSpec"].get("mMissileWidth"))}
    return rec


SLOTS = ["Q", "W", "E", "R"]


def normalize_summoners(st, R, used):
    """Summoner spells (client list, ids < 30) with their spell data from Shared/Spells, matched by icon name."""
    shared = load("game/shared.cdtb.bin.json")
    by_icon = {}
    for key, so in shared.items():
        if not isinstance(so, dict) or not key.startswith("Shared/Spells/"):
            continue
        for icon in (so.get("mSpell") or {}).get("mImgIconName") or []:
            stem = os.path.splitext(os.path.basename(icon))[0].lower()
            by_icon.setdefault(stem, []).append(key)
    out = {}
    for s in load("client/summoner-spells.json"):
        if not (0 < s["id"] < 30) or not s.get("name"):
            continue  # 30+: other modes (Poro King, Arena, Jade); 5: unused Backtrack
        stem = os.path.splitext(os.path.basename(s.get("iconPath", "")))[0].lower()
        keys = sorted(by_icon.get(stem, []), key=len)  # SummonerFlash before SummonerCherryFlash
        if not keys:
            print(f"summoner {s['id']} {s['name']}: no spell data")
            continue
        name = keys[0].split("/")[-1]
        rec = spell_record(name, shared[keys[0]], st, R, used, "summoner")
        out[str(s["id"])] = {"id": s["id"], "key": name, "name": s["name"], "description": s.get("description"),
                             "gameModes": s.get("gameModes", []), **{k: v for k, v in rec.items() if k != "name"}}
    return out


def normalize_champion(alias, st, R, used):
    low = alias.lower()
    path = os.path.join(SRC, "game", "data", "characters", low, f"{low}.bin.json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    if not isinstance(d, dict):
        return None
    cr = next((v for k, v in d.items() if isinstance(v, dict) and v.get("__type") == "CharacterRecord"
               and k.lower().endswith("/root")), None)
    if not cr:
        return None
    spell_objs = {k: v for k, v in d.items() if isinstance(v, dict) and v.get("__type") == "SpellObject"}
    abilities = {k: v for k, v in d.items() if isinstance(v, dict) and v.get("__type") == "AbilityObject"}

    def ability_of(root_path):
        for ap, ab in abilities.items():
            if ab.get("mRootSpell") == root_path or root_path in (ab.get("mChildSpells") or []):
                return ap, ab
        return None, None

    spells = {}
    roots = cr.get("spells") or []
    for i, root in enumerate(roots[:4]):
        ap, ab = ability_of(root)
        # Some ability records list only the recasts as children (e.g. Akali R).
        children = dict.fromkeys([root, *((ab or {}).get("mChildSpells") or [])])
        entry = {"root": root.split("/")[-1], "ability": (ab or {}).get("mName"), "spells": {}}
        for cp in children:
            if cp in spell_objs:
                nm = cp.split("/")[-1]
                entry["spells"][nm] = spell_record(nm, spell_objs[cp], st, R, used, alias)
        spells[SLOTS[i]] = entry
    pas = cr.get("mCharacterPassiveSpell")
    if pas:
        ap, ab = ability_of(pas)
        children = dict.fromkeys([pas, *((ab or {}).get("mChildSpells") or [])])
        entry = {"root": pas.split("/")[-1], "ability": (ab or {}).get("mName"), "spells": {}}
        for cp in children:
            if cp in spell_objs:
                nm = cp.split("/")[-1]
                entry["spells"][nm] = spell_record(nm, spell_objs[cp], st, R, used, alias)
        spells["P"] = entry
    # basic attacks (separate spells with a cast time)
    attacks = {}
    for k, so in spell_objs.items():
        nm = k.split("/")[-1]
        if "BasicAttack" in nm or "CritAttack" in nm:
            attacks[nm] = spell_record(nm, so, st, R, used, alias)
    used.add(cr.get("name", ""))
    return {
        "alias": alias,
        "name": st.get(cr.get("name")) or alias,
        "stats": char_stats(cr),
        "attack": attack_info(cr),
        "attackSpells": attacks,
        "spells": spells,
        "tags": cr.get("unitTagsString"),
        "purchaseIdentities": cr.get("purchaseIdentities", []),
        "flags": cr.get("flags"),
    }


# ---------------------------------------------------------------- local resolution and checks


def local_resolve(rec, extra_names=()):
    """References like mDataValue: "{69fe2b3a}" usually point to a value in the same object
    (here: "MaxRegenAmount"). We hash the object's names and replace the matching references."""
    names = [n for n in list(rec.get("dataValues", {})) + list(rec.get("calculations", {})) + list(extra_names)
             if isinstance(n, str) and not HASH_RE.match(n)]
    m = {"{" + fnv1a32(n) + "}": n for n in names}

    def fix(o):
        if isinstance(o, dict):
            return {m.get(k, k): (v if k == "__type" else fix(v)) for k, v in o.items()}
        if isinstance(o, list):
            return [fix(v) for v in o]
        return m.get(o, o) if isinstance(o, str) else o

    rec["dataValues"] = {m.get(k, k): v for k, v in rec.get("dataValues", {}).items()}
    rec["calculations"] = fix(rec.get("calculations", {}))


def scan_hashes(o, where, out, types):
    """Collects names that are still hashes (for unresolved.json)."""
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "__type":
                if isinstance(v, str) and HASH_RE.match(v):
                    types.setdefault(v, where)
                continue
            if HASH_RE.match(k):
                out.setdefault(k, where)
            scan_hashes(v, where, out, types)
    elif isinstance(o, list):
        for v in o:
            scan_hashes(v, where, out, types)
    elif isinstance(o, str) and HASH_RE.match(o):
        out.setdefault(o, where)


# ---------------------------------------------------------------- main


def main():
    if os.path.exists(os.path.join(SRC, ".download.json")):
        raise RuntimeError(f"{LABEL} download incomplete. Finish fetching before normalization.")
    version = load("content-metadata.json").get("version")
    if not version:
        raise RuntimeError(f"{LABEL} has no version")
    entries = load("game/en_us/data/menu/en_us/lol.stringtable.json")["entries"]
    st = StringTable(entries)
    R = Resolver()
    R.add_candidates(candidate_names(entries))
    used = set()

    unresolved, unknown_types = {}, {}
    items = normalize_items(st, R, used)
    for it in items.values():
        local_resolve(it)
        scan_hashes({"d": it["dataValues"], "c": it["calculations"]}, f"item {it['id']} {it['name']}", unresolved, unknown_types)
    runes = normalize_runes(st, R, used)
    for pk in runes["perks"].values():
        local_resolve(pk)
        scan_hashes({"d": pk["dataValues"], "c": pk["calculations"]}, f"perk {pk['id']} {pk['name']}", unresolved, unknown_types)
    summoners = normalize_summoners(st, R, used)
    for sp in summoners.values():
        local_resolve(sp)
        scan_hashes({"d": sp["dataValues"], "c": sp["calculations"]}, f"summoner {sp['key']}", unresolved, unknown_types)
    # SR champions only (ID < 1000); Jade_* (60001+) etc. are mode variants
    summary = [c for c in load("client/champion-summary.json") if 0 < c["id"] < 1000]
    if not summary:
        raise RuntimeError("Empty champion list")
    records = {}
    champ_index = {}
    n_ok = 0
    for c in summary:
        rec = normalize_champion(c["alias"], st, R, used)
        if not rec:
            raise RuntimeError(f"Cannot normalize {c['alias']} on {version}")
        rec["id"] = c["id"]
        rec["roles"] = c.get("roles", [])
        all_spells = [sp for e in rec["spells"].values() for sp in e["spells"].values()] + list(rec["attackSpells"].values())
        champ_names = [n for sp in all_spells for n in list(sp["dataValues"]) + list(sp["calculations"])]
        for sp in all_spells:
            local_resolve(sp, champ_names)
            scan_hashes({"d": sp["dataValues"], "c": sp["calculations"]}, f"{c['alias']}.{sp['script']}", unresolved, unknown_types)
        records[c["alias"]] = rec
        champ_index[c["alias"]] = {"id": c["id"], "name": rec["name"], "roles": rec["roles"], "stats": rec["stats"],
                                   "attack": rec["attack"],
                                   "spells": {s: e["root"] for s, e in rec["spells"].items()}}
        n_ok += 1

    strings = {}
    for k in used:
        t = st.get(k)
        if t:
            strings[k.lower()] = t
    meta = {
        "label": LABEL,
        "version": version,
        "statEnum": {str(k): {"stat": v[0], "confidence": v[1]} for k, v in STAT_ENUM.items()},
        "statFormula": STAT_FORMULA,
        "typeAliases": TYPE_ALIASES,
        "itemStatFields": ITEM_STATS,
        "counts": {"items": len(items), "perks": len(runes["perks"]), "summoners": len(summoners), "champions": n_ok, "strings": len(strings),
                   "hashCandidates": len(R.known), "unresolvedHashes": len(unresolved),
                   "unknownPartTypes": len(unknown_types)},
    }
    if os.path.exists(os.path.join(SRC, ".download.json")) or load("content-metadata.json").get("version") != version:
        raise RuntimeError("Data changed during normalization")
    for alias, rec in records.items():
        dump(f"champions/{alias}.json", rec)
    dump("items.json", items)
    dump("runes.json", runes)
    dump("summoners.json", summoners)
    dump("champions.json", champ_index)
    dump("strings.json", dict(sorted(strings.items())))
    dump("unresolved.json", {"names": dict(sorted(unresolved.items(), key=lambda kv: kv[1])),
                             "partTypes": unknown_types})
    dump("meta.json", meta)
    print(json.dumps(meta["counts"], indent=1))


if __name__ == "__main__":
    main()
