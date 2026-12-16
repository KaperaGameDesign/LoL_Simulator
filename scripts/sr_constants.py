"""
Extracts Summoner's Rift constants (CLASSIC mode) from map11.bin -> mechanics/datamined_sr_constants.md
Run after derive_data.py:  python scripts/sr_constants.py
"""
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MINION_TYPES = {4: "melee", 5: "caster", 6: "siege (cannon)", 7: "super"}


def load(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return json.load(f)


def r(x):
    if isinstance(x, float):
        x = round(x, 4)
        return int(x) if x == int(x) else x
    return x


def mmss(s):
    return f"{int(s) // 60}:{int(s) % 60:02d}"


def section(label):
    sr = load("data", "derived", f"sr_classic_{label}.json")
    m = load("data", "cdragon", label, "game", "data", "maps", "shipping", "map11", "map11.bin.json")
    c = sr["CLASSIC"]
    L = []
    xp = c["mExperienceCurveData"]
    req = xp["mExperienceRequiredPerLevel"]
    kill = xp.get("mExperienceGrantedForKillPerLevel", [])
    L += ["### XP curve (CLASSIC `mExperienceCurveData`)", "",
          "| level | total XP to next level | XP for killing a champion at this level |", "|---|---|---|"]
    for i in range(20):
        L.append(f"| {i + 1} | {r(req[i]) if i < len(req) else ''} | {r(kill[i]) if i < len(kill) else ''} |")
    extra = {k: v for k, v in xp.items() if k not in ("mExperienceRequiredPerLevel", "mExperienceGrantedForKillPerLevel", "__type", "__ref")}
    if extra:
        L += ["", "Other fields: `" + json.dumps(extra) + "`"]
    L += ["", "Levels 19–20 are only reachable through the top-lane role quest (see `economy_minions_gold_xp_turrets.md`).", ""]

    split = c["mExperienceModData"]["mPlayerMinionSplitXp"]
    L += ["### Minion XP split (`mPlayerMinionSplitXp`)", "",
          "XP multiplier per player when N allied champions are in range: " +
          ", ".join(f"{i + 1}→{r(v)}" for i, v in enumerate(split)), ""]

    d = c["mDeathTimes"]
    L += ["### Death timers (CLASSIC `mDeathTimes`)", "",
          "Base time (s) per level: " + ", ".join(f"L{i + 1}={r(v)}" for i, v in enumerate(d["mTimeDeadPerLevel"])), "",
          f"- scaling from {mmss(d['mScalingStartTime'])}, every {d['mScalingIncrementTime']} s, "
          f"+{r(d.get('mScalingPercentIncrease', 0) * 100)}% per step, cap ×{r(d['mScalingPercentCap'])}"]
    for p in d.get("mScalingPoints", []):
        L.append(f"- from {mmss(p['mStartTime'])}: +{r(p.get('mPercentIncrease', 0) * 100)}% per step")
    L.append("")

    # barracks: SR uses the config with the first wave at 0:30 and an upgrade every 90 s
    bks = {k: v for k, v in m.items() if isinstance(v, dict) and v.get("__type") == "BarracksConfig"}
    L += ["### Minion waves (`BarracksConfig`)", "",
          "`map11.bin` has 8 configs (modes and mutators: SR, Swiftplay, URF, events…), and none of them is explicitly linked to CLASSIC mode.",
          "Configs with the first wave at 0:30 and an upgrade every 90 s match SR (consistent with the wiki and the 26.1 notes). The others (50 s, or an upgrade every 40/60 s) are other modes.", ""]
    for k, v in bks.items():
        if not (v["InitialSpawnTimeSecs"] == 30 and v["UpgradeIntervalSecs"] == 90):
            continue
        L.append(f"**Config `{k}`**: first wave {mmss(v['InitialSpawnTimeSecs'])}, every {r(v['WaveSpawnIntervalSecs'])} s "
                 f"(a minion every {r(v['MinionSpawnIntervalSecs'])} s), stat upgrade every {r(v['UpgradeIntervalSecs'])} s, "
                 f"`UpgradesBeforeLateGameScaling`={v['UpgradesBeforeLateGameScaling']}, minion MS +{v['MoveSpeedIncreaseIncrement']} "
                 f"every {r(v['MoveSpeedIncreaseIntervalSecs'])} s from {mmss(v['MoveSpeedIncreaseInitialDelaySecs'])} (max {v['MoveSpeedIncreaseMaxTimes']}×), "
                 f"XP radius {r(v['ExpRadius'])}, gold radius {r(v['goldRadius'])}")
        L.append("")
        L.append("| type | count per wave | MinionUpgradeStats |")
        L.append("|---|---|---|")
        for u in v["units"]:
            wb = u["WaveBehavior"]
            if wb.get("__type") == "InhibitorWaveBehavior":
                cnt = f"after an inhibitor falls: {wb['SpawnCountPerInhibitorDown']} (1/2/3 inhibs)"
            else:
                parts = []
                for b in wb.get("behaviors", []):
                    t = mmss(b.get("StartTimeSecs", 0))
                    bb = b["Behavior"]
                    if "SpawnCount" in bb:
                        parts.append(f"from {t}: {bb['SpawnCount']}")
                    else:
                        parts.append(f"from {t}: rotation {bb['SpawnCountsByWave']} (wave by wave)")
                cnt = "; ".join(parts)
            st = {kk: r(vv) for kk, vv in u["MinionUpgradeStats"].items() if not kk.startswith(("__", "{"))}
            L.append(f"| {MINION_TYPES.get(u['MinionType'], u['MinionType'])} | {cnt} | `{json.dumps(st)}` |")
        L.append("")
    L += ["Note: the wiki and `mechanics/economy_minions_gold_xp_turrets.md` say waves spawn every 25 s from 14:00 and every 20 s from 30:00. The config has a fixed 30 s, so the shorter interval is most likely set by the map script, not `BarracksConfig`.",
          "Base minion stats (starting HP, AD, gold, XP) are in `data/derived/units_*.json` → `sru_orderminion*` / `sru_chaosminion*` and in `data/derived/map_units.md`.", ""]

    s = c.get("mSurrenderSettings", {})
    if s:
        L += ["### Surrender", "", "`" + json.dumps({k: r(v) if not isinstance(v, (dict, list)) else v for k, v in s.items() if k not in ('__type', '__ref')})[:800] + "`", ""]
    return L


def main():
    meta = {lab: load("data", "cdragon", lab, "content-metadata.json").get("version") for lab in ("live", "pbe")}
    L = ["# Summoner's Rift constants from the game files (datamine)", "",
         f"Source: `data/cdragon/<live|pbe>/game/data/maps/shipping/map11/map11.bin.json` (live `{meta['live']}`, PBE `{meta['pbe']}`).",
         "Generated by `scripts/sr_constants.py`. These numbers come straight from the game, so they win over the wiki in a conflict, except for things set by scripts (described below).", ""]
    live, pbe = section("live"), section("pbe")
    L += ["## Live (26.24)", ""] + live
    if live == pbe:
        L += ["## PBE (27.1)", "", "Identical to live (as of generation).", ""]
    else:
        L += ["## PBE (27.1)", ""] + pbe
    out = os.path.join(ROOT, "mechanics", "datamined_sr_constants.md")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(L))
    print("OK ->", out)


if __name__ == "__main__":
    main()
