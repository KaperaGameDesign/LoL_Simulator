"""
Builds readable summaries from the raw game files (CommunityDragon) -> data/derived/

  units_{live,pbe}.json         base stats of all units (champions, monsters, minions): HP, AD, armor, MR, AS, gold, XP...
  sr_classic_{live,pbe}.json    CLASSIC mode config on Summoner's Rift (minion waves, XP curve, death timers...)
  diff_live_vs_pbe.md           what changes in the new season (items, runes, champions, monsters, systems)
                                (items and abilities are compared in memory; the tool data is built by normalize.py)
  map_units.md                  table of monsters, minions, objectives (live vs PBE)

Run from the "LoL tool" folder:  python scripts/derive_data.py
"""
import html
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CD = os.path.join(ROOT, "data", "cdragon")
OUT = os.path.join(ROOT, "data", "derived")
os.makedirs(OUT, exist_ok=True)


def load(*p):
    with open(os.path.join(*p), encoding="utf-8") as f:
        return json.load(f)


def dump(obj, name):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


def r(x, n=4):
    if isinstance(x, float):
        x = round(x, n)
        return int(x) if x == int(x) else x
    if isinstance(x, list):
        return [r(i, n) for i in x]
    return x


def strip_html(s):
    s = re.sub(r"<br\s*/?>", "\n", s or "")
    s = re.sub(r"<[^>]+>", "", s)
    return html.unescape(s).strip()


# ------------------------------------------------------------------ units
def unit_record(binfile):
    b = load(binfile)
    for k, v in b.items():
        if isinstance(v, dict) and v.get("__type") == "CharacterRecord":
            out = {}
            for kk, vv in v.items():
                if isinstance(vv, dict) and "baseValue" in vv:
                    out[kk.replace("Modifiable", "")] = r(vv["baseValue"])
                elif isinstance(vv, (int, float, str, bool)) and not kk.startswith("{"):
                    out[kk] = r(vv)
            ar = v.get("primaryAbilityResource") or {}
            res = {}
            for kk, vv in ar.items():
                if isinstance(vv, dict) and "baseValue" in vv:
                    res[kk] = r(vv["baseValue"])
                elif isinstance(vv, (int, float)):
                    res[kk] = r(vv)
            if res:
                out["primaryAbilityResource"] = res
            ba = v.get("basicAttack") or {}
            for kk in ("mAttackTotalTime", "mAttackCastTime", "mAttackDelayCastOffsetPercent"):
                if kk in ba:
                    out["basicAttack." + kk] = r(ba[kk])
            ctd = v.get("characterToolData") or {}
            if "championId" in ctd:
                out["championId"] = ctd["championId"]
            if "roles" in ctd:
                out["roles"] = ctd["roles"]
            return out
    return None


def spells_of(binfile):
    b = load(binfile)
    out = {}
    for k, v in b.items():
        if not isinstance(v, dict) or v.get("__type") != "SpellObject":
            continue
        sp = v.get("mSpell")
        if not isinstance(sp, dict):
            continue
        e = {}
        dv = {}
        for d in sp.get("DataValues") or sp.get("mDataValues") or []:
            if "mName" in d:
                dv[d["mName"]] = r(d.get("mValues", []))
        if dv:
            e["DataValues"] = dv
        for f in ("cooldownTime", "mana", "castRange", "castRadius", "mCastTime", "missileSpeed"):
            if f in sp:
                e[f] = r(sp[f])
        if sp.get("mSpellCalculations"):
            e["calculations"] = sp["mSpellCalculations"]
        if e:
            out[v.get("ObjectName") or k] = e
    return out


# ------------------------------------------------------------------ items
STAT_SKIP = {"itemID", "price", "maxStack", "epicness", "LastMajorChangeMajorPatchVersion",
             "LastMajorChangeMinorPatchVersion", "mItemAttributes", "{f3150ff5}"}


def items_of(label):
    client = {i["id"]: i for i in load(CD, label, "client", "items.json")}
    binf = load(CD, label, "game", "items.cdtb.bin.json")
    out = {}
    for k, v in binf.items():
        if not isinstance(v, dict) or v.get("__type") != "ItemData":
            continue
        iid = v.get("itemID")
        c = client.get(iid, {})
        stats = {kk: r(vv) for kk, vv in v.items()
                 if isinstance(vv, (int, float)) and not isinstance(vv, bool)
                 and kk not in STAT_SKIP and not kk.startswith("{")}
        dv = {d["mName"]: r(d.get("mValue", 0)) for d in v.get("mDataValues", []) if "mName" in d}
        out[iid] = {
            "id": iid,
            "name": c.get("name"),
            "priceTotal": c.get("priceTotal"),
            "priceCombine": v.get("price", 0),
            "inStore": c.get("inStore"),
            "from": c.get("from", []),
            "to": c.get("to", []),
            "categories": v.get("mCategories", []),
            "requiredChampion": c.get("requiredChampion") or None,
            "stats": stats,
            "dataValues": dv,
            "calculations": v.get("mItemCalculations", {}),
            "lastMajorChange": (f'{v["LastMajorChangeMajorPatchVersion"]}.{v.get("LastMajorChangeMinorPatchVersion", 0)}'
                                if "LastMajorChangeMajorPatchVersion" in v else None),
            "description": strip_html(c.get("description")),
            "icon": f"images/cdragon/pbe/items/{iid}.png",
        }
    return out


# ------------------------------------------------------------------ SR config
SKIP_TYPES = {"VfxSystemDefinitionData", "ResourceResolver", "StaticMaterialDef", "RotatingBannerSet",
              "EsportsBannerData", "EsportsRotatingBannerConfiguration", "MapSkin",
              "FeatureAudioDataProperties", "MapAudioDataProperties", "AnnouncementStyleBasic",
              "AnnouncementStyleOneIcon", "AnnouncementIcon", "LoadScreenTipConfiguration"}


def sr_classic(label):
    m = load(CD, label, "game", "data", "maps", "shipping", "map11", "map11.bin.json")

    def res(x, depth, seen):
        if isinstance(x, str) and x in m and depth < 6 and x not in seen:
            o = m[x]
            if isinstance(o, dict) and o.get("__type") in SKIP_TYPES:
                return x
            return {"__ref": x, **res(o, depth + 1, seen | {x})} if isinstance(o, dict) else o
        if isinstance(x, dict):
            return {k: res(v, depth, seen) for k, v in x.items()}
        if isinstance(x, list):
            return [res(v, depth, seen) for v in x]
        return r(x) if isinstance(x, float) else x

    mode = m.get("Maps/Shipping/Map11/Modes/CLASSIC")
    out = {"CLASSIC": res(mode, 0, set()) if mode else None}
    # plus all objects of the key types (various modes / mutators)
    keep = {"BarracksConfig", "ExperienceCurveData", "DeathTimes", "ExperienceModData", "RoleBoundQuestConfig",
            "NeutralCampIdentifier", "GameModeDefaultStats", "MissionBuffData", "SurrenderData", "GameModeMapData"}
    for k, v in m.items():
        if isinstance(v, dict) and v.get("__type") in keep:
            out.setdefault("_all_" + v["__type"], {})[k] = res(v, 5, set())
    return out


# ------------------------------------------------------------------ diff helpers
def fmt(v):
    if isinstance(v, list):
        if len(set(map(str, v))) == 1:
            return str(v[0])
        return "/".join(str(i) for i in v)
    return str(v)


def dict_diff(a, b):
    lines = []
    for k in sorted(set(a) | set(b)):
        if a.get(k) != b.get(k):
            if k not in a:
                lines.append(f"`{k}`: (new) {fmt(b[k])}")
            elif k not in b:
                lines.append(f"`{k}`: {fmt(a[k])} → (removed)")
            else:
                lines.append(f"`{k}`: {fmt(a[k])} → {fmt(b[k])}")
    return lines


def main():
    meta = {lab: load(CD, lab, "content-metadata.json").get("version") for lab in ("live", "pbe")}
    print("Versions:", meta)
    units, items, spells, sr = {}, {}, {}, {}
    for lab in ("live", "pbe"):
        chars = os.path.join(CD, lab, "game", "data", "characters")
        units[lab], spells[lab] = {}, {}
        for n in sorted(os.listdir(chars)):
            f = os.path.join(chars, n, n + ".bin.json")
            if not os.path.exists(f):
                continue
            rec = unit_record(f)
            if rec:
                units[lab][n] = rec
            if not n.startswith(("sru_", "srt_")):
                spells[lab][n] = spells_of(f)
        items[lab] = items_of(lab)
        sr[lab] = sr_classic(lab)
        dump(units[lab], f"units_{lab}.json")
        dump(sr[lab], f"sr_classic_{lab}.json")
        print(lab, "units:", len(units[lab]), "items:", len(items[lab]), "champ spell files:", len(spells[lab]))

    # ---------------- diff markdown
    L = [f"# Live vs PBE — differences from the game files",
         "",
         f"- live: `{meta['live']}` (patch 26.24)",
         f"- PBE: `{meta['pbe']}` (patch 27.1 — new season)",
         "- Generated by `scripts/derive_data.py` from CommunityDragon data. PBE changes daily — regenerate after re-downloading.",
         "- Numbers in raw file form (e.g. 0.35 = 35%). Field names: `mFlatHPPoolMod` = HP, `mPercentAttackSpeedMod` = AS, `mFlatSpellBlockMod` = MR, etc.",
         ""]

    # items
    il, ip = items["live"], items["pbe"]
    in_store = lambda d, i: d[i].get("inStore")
    new_items = [i for i in ip if i not in il]
    gone_items = [i for i in il if i not in ip]
    L += ["## Items", ""]
    L += ["### New items (on PBE, not on live)", ""]
    for i in sorted(new_items):
        it = ip[i]
        L.append(f"- **{it['name']}** (`{i}`) — {it['priceTotal']} g, inStore={it['inStore']}, stats: "
                 + ", ".join(f"{k}={v}" for k, v in it["stats"].items()))
        if it["description"]:
            L.append("  > " + it["description"].replace("\n", " · ")[:600])
    L += ["", "### Removed items", ""]
    for i in sorted(gone_items):
        L.append(f"- **{il[i]['name']}** (`{i}`)")
    L += ["", "### Changed items",
          "Shop items + all SR IDs < 10000 outside the shop (role quests 1200–1222, pets, rewards). Mode variants (ID ≥ 10000) only if they are in the shop.", ""]
    changed = 0
    for i in sorted(set(il) & set(ip)):
        a, b = il[i], ip[i]
        if not (a.get("inStore") or b.get("inStore") or i < 10000):
            continue
        d = []
        if a["priceTotal"] != b["priceTotal"]:
            d.append(f"price: {a['priceTotal']} → {b['priceTotal']}")
        if a["name"] != b["name"]:
            d.append(f"name: {a['name']} → {b['name']}")
        if a["inStore"] != b["inStore"]:
            d.append(f"inStore: {a['inStore']} → {b['inStore']}")
        if a["from"] != b["from"]:
            d.append(f"recipe: {a['from']} → {b['from']}")
        d += dict_diff(a["stats"], b["stats"])
        d += dict_diff(a["dataValues"], b["dataValues"])
        if json.dumps(a["calculations"], sort_keys=True) != json.dumps(b["calculations"], sort_keys=True):
            d.append("calculations (`mItemCalculations`) changed — details in items_*.json")
        if d:
            changed += 1
            L.append(f"- **{b['name']}** (`{i}`, lastMajorChange {a['lastMajorChange']} → {b['lastMajorChange']})")
            for x in d:
                L.append(f"  - {x}")
            if a["description"] != b["description"]:
                L.append("  - PBE description: " + b["description"].replace("\n", " · ")[:700])
    L += ["", f"_Changed items: {changed}_", ""]

    # perks
    pl = {p["id"]: p for p in load(CD, "live", "client", "perks.json")}
    pp = {p["id"]: p for p in load(CD, "pbe", "client", "perks.json")}
    L += ["## Runes (perks)", ""]
    for i in sorted(set(pp) - set(pl)):
        L.append(f"- **NEW: {pp[i]['name']}** (`{i}`): " + strip_html(pp[i].get("longDesc")).replace("\n", " · ")[:900])
    for i in sorted(set(pl) - set(pp)):
        L.append(f"- **REMOVED: {pl[i]['name']}** (`{i}`)")
    for i in sorted(set(pl) & set(pp)):
        a, b = strip_html(pl[i].get("longDesc")), strip_html(pp[i].get("longDesc"))
        if a != b or pl[i]["name"] != pp[i]["name"]:
            L.append(f"- **CHANGED: {pp[i]['name']}** (`{i}`)")
            L.append("  - live: " + a.replace("\n", " · ")[:500])
            L.append("  - PBE: " + b.replace("\n", " · ")[:500])
    sl = load(CD, "live", "client", "perkstyles.json")["styles"]
    sp_ = load(CD, "pbe", "client", "perkstyles.json")["styles"]

    def slots(styles):
        o = {}
        for s in styles:
            o[s["name"]] = [[pp.get(x, pl.get(x, {})).get("name", x) for x in sl_["perks"]] for sl_ in s["slots"]]
        return o
    a_s, b_s = slots(sl), slots(sp_)
    for t in sorted(set(a_s) | set(b_s)):
        if a_s.get(t) != b_s.get(t):
            L.append(f"- Tree **{t}** — PBE: " + " | ".join(", ".join(map(str, row)) for row in b_s.get(t, [])))
    L.append("")

    # summoner spells
    ssl = {s["id"]: s for s in load(CD, "live", "client", "summoner-spells.json")}
    ssp = {s["id"]: s for s in load(CD, "pbe", "client", "summoner-spells.json")}
    ss_lines = []
    for i in sorted(set(ssl) | set(ssp)):
        a, b = ssl.get(i), ssp.get(i)
        if a is None:
            ss_lines.append(f"- NEW: {b['name']}")
        elif b is None:
            ss_lines.append(f"- REMOVED: {a['name']}")
        elif strip_html(a.get("description")) != strip_html(b.get("description")) or a.get("cooldown") != b.get("cooldown"):
            ss_lines.append(f"- {b['name']}: cd {a.get('cooldown')} → {b.get('cooldown')}; PBE: {strip_html(b.get('description'))[:300]}")
    L += ["## Summoner spells", ""] + (ss_lines or ["No changes."]) + [""]

    # champions base stats
    STATS = ["baseHP", "hpPerLevel", "baseStaticHPRegen", "hpRegenPerLevel", "baseDamage", "damagePerLevel",
             "baseArmor", "armorPerLevel", "baseMR", "mrPerLevel", "baseMoveSpeed", "attackRange",
             "attackSpeed", "attackSpeedRatio", "attackSpeedPerLevel"]
    champs_l = {n: u for n, u in units["live"].items() if "championId" in u}
    champs_p = {n: u for n, u in units["pbe"].items() if "championId" in u}
    L += ["## Champions", ""]
    newc = sorted(set(champs_p) - set(champs_l))
    if newc:
        L.append("New champions on PBE: " + ", ".join(newc))
    L += ["", "### Base stats", ""]
    nb = 0
    for n in sorted(set(champs_l) & set(champs_p)):
        d = dict_diff({k: champs_l[n].get(k) for k in STATS if k in champs_l[n]},
                      {k: champs_p[n].get(k) for k in STATS if k in champs_p[n]})
        if d:
            nb += 1
            L.append(f"- **{n}**: " + "; ".join(d))
    if not nb:
        L.append("No changes.")
    L += ["", "### Abilities (DataValues / CD / cost)", ""]
    ns = 0
    for n in sorted(set(spells["live"]) & set(spells["pbe"])):
        if n not in champs_l:
            continue
        a, b = spells["live"][n], spells["pbe"][n]
        lines = []
        for s in sorted(set(a) | set(b)):
            sa, sb = a.get(s, {}), b.get(s, {})
            if s not in a:
                lines.append(f"  - `{s}`: new spell object")
                continue
            if s not in b:
                lines.append(f"  - `{s}`: removed")
                continue
            d = dict_diff(sa.get("DataValues", {}), sb.get("DataValues", {}))
            for f in ("cooldownTime", "mana", "castRange"):
                if sa.get(f) != sb.get(f):
                    d.append(f"`{f}`: {fmt(sa.get(f))} → {fmt(sb.get(f))}")
            if json.dumps(sa.get("calculations"), sort_keys=True) != json.dumps(sb.get("calculations"), sort_keys=True):
                d.append("calculations changed")
            if d:
                lines.append(f"  - `{s}`: " + "; ".join(d))
        if lines:
            ns += 1
            L.append(f"- **{n}**")
            L += lines
    if not ns:
        L.append("No changes.")
    L.append("")

    # map units
    L += ["## Monsters, minions, objectives (base stats)", ""]
    MSTATS = ["baseHP", "baseDamage", "baseArmor", "baseMR", "attackSpeed", "baseMoveSpeed",
              "goldGivenOnDeath", "expGivenOnDeath", "localGoldGivenOnDeath", "globalGoldGivenOnDeath",
              "globalExpGivenOnDeath"]
    nm = 0
    for n in sorted(set(units["live"]) | set(units["pbe"])):
        if not n.startswith(("sru_", "srt_")):
            continue
        a, b = units["live"].get(n), units["pbe"].get(n)
        if a is None or b is None:
            L.append(f"- **{n}**: {'new on PBE' if a is None else 'removed on PBE'}")
            nm += 1
            continue
        d = dict_diff({k: a[k] for k in MSTATS if k in a}, {k: b[k] for k in MSTATS if k in b})
        if d:
            nm += 1
            L.append(f"- **{n}**: " + "; ".join(d))
    if not nm:
        L.append("No changes.")
    L.append("")

    # SR systems
    L += ["## Map systems (map11.bin: minion waves, XP, death timers, role quests...)", ""]
    sd = []
    for t in ("_all_BarracksConfig", "_all_ExperienceCurveData", "_all_DeathTimes", "_all_ExperienceModData",
              "_all_RoleBoundQuestConfig", "_all_NeutralCampIdentifier", "_all_GameModeDefaultStats",
              "_all_MissionBuffData", "_all_SurrenderData"):
        a, b = sr["live"].get(t, {}), sr["pbe"].get(t, {})
        if json.dumps(a, sort_keys=True) != json.dumps(b, sort_keys=True):
            added = set(b) - set(a)
            removed = set(a) - set(b)
            mod = [k for k in set(a) & set(b) if json.dumps(a[k], sort_keys=True) != json.dumps(b[k], sort_keys=True)]
            sd.append(f"- `{t[5:]}`: added {len(added)}, removed {len(removed)}, changed {len(mod)} — compare `sr_classic_live.json` with `sr_classic_pbe.json`")
    L += (sd or ["No changes in these objects."]) + [""]

    with open(os.path.join(OUT, "diff_live_vs_pbe.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(L))

    # ---------------- map units table
    T = ["# Map units — base stats (from the game files)", "",
         "Base values from `CharacterRecord` (level 1 / before time scaling). Scaling with time/level lives in scripts and `sr_classic_*.json` (e.g. `MinionUpgradeStats`).",
         "Columns: live → PBE where they differ.", "",
         "⚠️ **Jungle monsters: the `CharacterRecord` values are NOT what is in the game.** Camps get HP, gold and XP from map scripts and camp-level scaling. Example: the `sru_blue` file has 3750 HP / 200 g / 400 XP, while the wiki and the 26.1 notes give Blue Sentinel 2300 HP / 90 g / 95 XP. Use `mechanics/jungle_pets_objectives.md` for camp numbers, and this table for combat stats (AS, MS, types) and minions.",
         "Some units are leftovers from removed systems (e.g. `sru_atakhan` — Atakhan removed in 26.1) or props / event units.", "",
         "| unit | HP | AD | armor | MR | AS | MS | gold | XP |", "|---|---|---|---|---|---|---|---|---|"]
    for n in sorted(set(units["live"]) | set(units["pbe"])):
        if not n.startswith(("sru_", "srt_")):
            continue
        a, b = units["live"].get(n, {}), units["pbe"].get(n, {})
        row = [n]
        for k in ("baseHP", "baseDamage", "baseArmor", "baseMR", "attackSpeed", "baseMoveSpeed", "goldGivenOnDeath", "expGivenOnDeath"):
            va, vb = a.get(k, ""), b.get(k, "")
            row.append(f"{va}" if va == vb else f"{va} → {vb}")
        T.append("| " + " | ".join(map(str, row)) + " |")
    with open(os.path.join(OUT, "map_units.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(T) + "\n")
    print("OK ->", OUT)


if __name__ == "__main__":
    main()
