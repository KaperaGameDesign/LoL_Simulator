"""
Downloads LoL data into the "LoL tool" folder.

Sources:
  - CommunityDragon (game file datamine)   -> data/cdragon/{live,pbe}, images/cdragon/pbe
    live is only used for diffing against PBE; PBE is the source of truth.
  - Data Dragon (Riot's official CDN)      -> images/ddragon (only splash/loading art and minimaps)

Usage (from the "LoL tool" folder):
    python scripts/fetch_data.py                # everything
    python scripts/fetch_data.py --no-splash    # without splash/loading art

Files that already exist are skipped (safe to interrupt and resume).
Versions are resolved automatically: the current "latest" and "pbe" from CommunityDragon.
"""
import argparse
import json
import os
import sys
import time
import tempfile
from pathlib import Path
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DD = "https://ddragon.leagueoflegends.com"
CD = "https://raw.communitydragon.org"
UA = {"User-Agent": "lol-tool-data-fetch/1.0"}

failed = []


def get(url, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(1 + i * 2)
        except Exception:
            time.sleep(1 + i * 2)
    return None


def get_json(url):
    b = get(url)
    return json.loads(b) if b else None


def atomic_write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
    os.replace(tmp.name, path)


def save(url, rel):
    path = os.path.join(ROOT, rel)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return True
    b = get(url)
    if not b:
        failed.append((url, rel))
        return False
    if rel.endswith(".json"):
        json.loads(b)
    atomic_write(path, b)
    return True


def run(jobs, label, workers=24):
    jobs = list(dict.fromkeys(jobs))  # dedupe, keep order
    print(f"[{label}] {len(jobs)} files...", flush=True)
    done = 0
    with ThreadPoolExecutor(workers) as ex:
        futs = [ex.submit(save, u, r) for u, r in jobs]
        for f in as_completed(futs):
            f.result()
            done += 1
            if done % 250 == 0:
                print(f"  {done}/{len(jobs)}", flush=True)
    print(f"[{label}] done", flush=True)


def cd_asset(patch, lol_game_data_path):
    """'/lol-game-data/assets/ASSETS/Items/Icons2D/x.png' -> full CommunityDragon URL."""
    p = lol_game_data_path.replace("/lol-game-data/assets/", "").lower()
    return f"{CD}/{patch}/plugins/rcp-be-lol-game-data/global/default/{p}"


# ---------------------------------------------------------------- Data Dragon (art only)
def ddragon_art(no_splash):
    """Splash and loading art of base skins, plus minimaps. This is the only thing missing from CommunityDragon PBE.
    Data and icons come from PBE (CommunityDragon), so Data Dragon JSONs are not saved."""
    ver = get_json(f"{DD}/api/versions.json")[0]
    print("Data Dragon (art):", ver)
    champs = get_json(f"{DD}/cdn/{ver}/data/en_US/champion.json")["data"]
    img = "images/ddragon"
    jobs = [(f"{DD}/cdn/{ver}/img/map/{m}", f"{img}/map/{m}") for m in ["map11.png", "map12.png", "map30.png"]]
    if not no_splash:
        for cid in champs:
            jobs.append((f"{DD}/cdn/img/champion/splash/{cid}_0.jpg", f"{img}/splash/{cid}_0.jpg"))
            jobs.append((f"{DD}/cdn/img/champion/loading/{cid}_0.jpg", f"{img}/loading/{cid}_0.jpg"))
    run(jobs, "ddragon art")


# ---------------------------------------------------------- CommunityDragon
CLIENT_FILES = [
    "champion-summary.json", "items.json", "perks.json", "perkstyles.json",
    "summoner-spells.json", "maps.json", "queues.json", "champion-rune-recommendations.json",
    "championperkstylemap.json", "cherry-augments.json", "augment-lists.json",
    "game-mode-mutators.json", "hovertips.json", "skins.json", "skinlines.json",
    "statstones.json", "objectives.json", "universes.json",
]

GAME_FILES = [
    "game/items.cdtb.bin.json",                       # full item data (stats, scripts, calculations)
    "game/global/champions/champions.bin.json",
    "game/data/maps/shipping/map11/map11.bin.json",   # Summoner's Rift: minions, camps, turrets, objectives
    "game/data/maps/shipping/common/common.bin.json",
    "game/data/maps/shipping/map12/map12.bin.json",   # ARAM
    "game/common.bin.json",
    "game/gameplay.bin.json",
    "game/perks.cdtb.bin.json",                      # runes: DataValues, calculations (like items)
    "game/shared.cdtb.bin.json",                     # Shared/Spells: summoner spells (DataValues, calculations)
    "game/gameplay.playerperks.bin.json",
    "game/en_us/data/menu/en_us/lol.stringtable.json",  # tooltip strings (keys -> EN)
    "game/pl_pl/data/menu/en_us/lol.stringtable.json",  # tooltip strings (keys -> PL)
]


def require_files(out, names):
    for name in names:
        path = Path(ROOT, out, name)
        if not path.is_file() or not path.stat().st_size:
            raise RuntimeError(f"Missing required file {path}")


def cdragon(patch, label, char_names, want_images):
    meta = get_json(f"{CD}/{patch}/content-metadata.json") or {}
    version = meta.get("version")
    if not version:
        raise RuntimeError(f"No remote version for {patch}")
    print(f"CommunityDragon {patch}: {version}")
    out = f"data/cdragon/{label}"
    folder = Path(ROOT, out)
    published = folder / "content-metadata.json"
    pending = folder / ".download.json"
    markers = [p for p in (published, pending) if p.exists()]
    nonempty = folder.exists() and any(folder.iterdir())
    images = Path(ROOT, "images", "cdragon", label)
    nonempty = nonempty or (want_images and images.exists() and any(images.iterdir()))
    if (nonempty and not markers) or any(json.loads(p.read_bytes()).get("version") != version for p in markers):
        raise RuntimeError(f"Refusing to mix versions. Archive {out} and its corresponding images before downloading {version}.")
    atomic_write(pending, json.dumps(meta, indent=2).encode())
    download_snapshot(patch, label, char_names, want_images, out)
    after = get_json(f"{CD}/{patch}/content-metadata.json") or {}
    if after.get("version") != version:
        atomic_write(pending, b'{"version": null}')
        raise RuntimeError(f"{patch} changed during download. Archive the incomplete folder and restart.")
    os.replace(pending, published)


def download_snapshot(patch, label, char_names, want_images, out):

    cbase = f"{CD}/{patch}/plugins/rcp-be-lol-game-data/global/default/v1"
    jobs = [(f"{cbase}/{f}", f"{out}/client/{f}") for f in CLIENT_FILES]
    jobs += [(f"{CD}/{patch}/{g}", f"{out}/{g}") for g in GAME_FILES]
    run(jobs, f"cdragon {label} json")
    required = ["client/champion-summary.json", "client/items.json", "client/perks.json",
                "client/perkstyles.json", "client/summoner-spells.json"]
    # Live is used for diffs only. Some live snapshots lack shared.cdtb.bin.json.
    required.extend(g for g in GAME_FILES if label == "pbe" or g != "game/shared.cdtb.bin.json")
    require_files(out, required)

    summary = json.load(open(os.path.join(ROOT, out, "client/champion-summary.json"), encoding="utf-8"))
    champs = [c for c in summary if c["id"] > 0]
    jobs = [(f"{cbase}/champions/{c['id']}.json", f"{out}/client/champions/{c['id']}.json") for c in champs]
    names = set(char_names) | {c["alias"].lower() for c in champs}
    jobs += [(f"{CD}/{patch}/game/data/characters/{n}/{n}.bin.json",
              f"{out}/game/data/characters/{n}/{n}.bin.json") for n in sorted(names)]
    run(jobs, f"cdragon {label} champions + character bins")
    required_bins = [c["alias"].lower() for c in champs if c["id"] < 1000]
    require_files(out, [f"game/data/characters/{n}/{n}.bin.json" for n in required_bins])

    if not want_images:
        return
    img = f"images/cdragon/{label}"
    jobs = []
    items = json.load(open(os.path.join(ROOT, out, "client/items.json"), encoding="utf-8"))
    for it in items:
        if it.get("iconPath"):
            jobs.append((cd_asset(patch, it["iconPath"]), f"{img}/items/{it['id']}.png"))
    perks = json.load(open(os.path.join(ROOT, out, "client/perks.json"), encoding="utf-8"))
    for p in perks:
        if p.get("iconPath"):
            jobs.append((cd_asset(patch, p["iconPath"]), f"{img}/perks/{p['id']}.png"))
    styles = json.load(open(os.path.join(ROOT, out, "client/perkstyles.json"), encoding="utf-8"))
    for s in styles.get("styles", []):
        if s.get("iconPath"):
            jobs.append((cd_asset(patch, s["iconPath"]), f"{img}/perkstyles/{s['id']}.png"))
    ss = json.load(open(os.path.join(ROOT, out, "client/summoner-spells.json"), encoding="utf-8"))
    for s in ss:
        if s.get("iconPath"):
            jobs.append((cd_asset(patch, s["iconPath"]), f"{img}/summoner-spells/{s['id']}.png"))
    for c in champs:
        jobs.append((f"{cbase}/champion-icons/{c['id']}.png", f"{img}/champion-icons/{c['id']}.png"))
        cj = os.path.join(ROOT, out, f"client/champions/{c['id']}.json")
        if os.path.exists(cj):
            d = json.load(open(cj, encoding="utf-8"))
            alias = d["alias"]
            if d.get("passive", {}).get("abilityIconPath"):
                jobs.append((cd_asset(patch, d["passive"]["abilityIconPath"]), f"{img}/abilities/{alias}_P.png"))
            for s in d.get("spells", []):
                if s.get("abilityIconPath"):
                    jobs.append((cd_asset(patch, s["abilityIconPath"]), f"{img}/abilities/{alias}_{s['spellKey'].upper()}.png"))
    # forms a kit shows on the timeline (ui.forms): Jinx's weapons, Q1 = Fishbones, Q2 = Pow-Pow
    for n in ("Jinx_Q1", "Jinx_Q2"):
        jobs.append((f"{CD}/{patch}/game/assets/characters/jinx/hud/icons2d/{n.lower()}.png", f"{img}/abilities/{n}.png"))
    for n in ("Aatrox_Q2", "Aatrox_Q3"):
        jobs.append((f"{CD}/{patch}/game/assets/characters/aatrox/hud/icons2d/{n.lower()}.png", f"{img}/abilities/{n}.png"))
    for n in ("Akali_E2", "Akali_R2"):
        jobs.append((f"{CD}/{patch}/game/assets/characters/akali/hud/icons2d/{n.lower()}.png", f"{img}/abilities/{n}.png"))
    for champ, icon, n in (("aurora", "auroraq2", "Aurora_Q2"), ("camille", "camille_q2", "Camille_Q2"), ("camille", "camille_q3", "Camille_Q3")):
        jobs.append((f"{CD}/{patch}/game/assets/characters/{champ}/hud/icons2d/{icon}.png", f"{img}/abilities/{n}.png"))
    aug = json.load(open(os.path.join(ROOT, out, "client/cherry-augments.json"), encoding="utf-8"))
    for a in aug:
        if a.get("augmentSmallIconPath"):
            jobs.append((cd_asset(patch, a["augmentSmallIconPath"]), f"{img}/arena-augments/{a['id']}.png"))
    run(jobs, f"cdragon {label} images")


def monster_icons(file_list):
    """HUD icons of monsters / minions / turrets from the game files (PBE)."""
    jobs = []
    for line in file_list:
        if line.startswith("game/assets/characters/") and "/hud/" in line and line.endswith(".png"):
            name = line.split("/")[3]
            if name.startswith(("sru_", "srt_", "ha_")) or "turret" in name or "inhibitor" in name or "nexus" in name:
                jobs.append((f"{CD}/pbe/{line}", "images/cdragon/pbe/map-units/" + "/".join(line.split("/")[3:])))
        if line.startswith("game/assets/ux/minimap/icons/") and line.endswith(".png"):
            jobs.append((f"{CD}/pbe/{line}", "images/cdragon/pbe/minimap-icons/" + line.split("/")[-1]))
    run(jobs, "monster/minion/minimap icons")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-splash", action="store_true")
    a = ap.parse_args()

    ddragon_art(a.no_splash)

    print("Downloading the PBE file list (60 MB)...", flush=True)
    raw = get(f"{CD}/pbe/cdragon/files.exported.txt").decode("utf-8")
    file_list = raw.splitlines()
    # all Summoner's Rift "characters" other than champions: monsters, minions, turrets, pets
    char_names = set()
    for line in file_list:
        parts = line.split("/")
        if (len(parts) == 5 and parts[:3] == ["game", "data", "characters"]
                and parts[4] == parts[3] + ".bin.json" and parts[3].startswith(("sru_", "srt_"))):
            char_names.add(parts[3])

    cdragon("latest", "live", char_names, want_images=False)
    cdragon("pbe", "pbe", char_names, want_images=True)
    monster_icons(file_list)

    if failed:
        p = os.path.join(ROOT, "data/_failed_downloads.txt")
        with open(p, "w", encoding="utf-8") as f:
            for u, r in failed:
                f.write(f"{u}\t{r}\n")
        print(f"Failed: {len(failed)} (list in data/_failed_downloads.txt)")
    print("DONE")


if __name__ == "__main__":
    main()
