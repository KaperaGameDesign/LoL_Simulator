# Sezon 2027 (patch 27.1) + ostatni patch 2026 (26.24)

Stan na 2026-12-09. Live = **26.24** (wewnętrznie klient `16.24`), PBE = **27.1** (wewnętrznie `17.1`).
Riot numeruje patche marketingowo „rok.numer” (26.x, 27.x), a pliki gry / Data Dragon mają numerację o 10 niższą (16.x, 17.x). To ta sama rzecz.

- Patch 27.1 na live: **czwartek 7 stycznia 2027** (wg GameRiv, nie oficjalnie).
- Ranked 2026 S3 kończy się **2027-01-06 23:59** czasu serwera; między sezonami ranked jest wyłączony.
- Dane PBE z nowym sezonem są już ściągnięte: `data/cdragon/pbe/` (itemy, runy, staty, tooltipy) + grafiki `images/cdragon/pbe/`.
- Porównanie live vs PBE (co nowe, co zmienione, co usunięte): `data/derived/diff_live_vs_pbe.md` (wygenerowane z plików gry, więc pewniejsze niż artykuły).

Legenda pewności: **[Riot]** zapowiedziane przez Riot (Dev Update 17.11.2026) · **[PBE]** liczby z tooltipów PBE (mogą się zmienić) · **[plotka]** tweet/leak.

---

## Runy

### Titanborn — nowy Keystone (Resolve) ✔ tooltip z gry PBE (`sources/screenshots/2026-12-09_titanborn_tooltip_pbe.webp`)
- Każda sekunda walki z championami: **+1% armora i MR**, max **7 stacków** (7%).
- „Walka z championami” trwa **4 s** po zwykłych obrażeniach i **2 s** po obrażeniach okresowych (DoT).
- Przy 7 stackach stan **Titanic**: **+15% rozmiaru**.
- W stanie Titanic **trafienie on-hit w championa** wywołuje falę uderzeniową wokół celu. Fala zadaje **3% max HP** (melee; ranged **1,5%** wg plików) jako **adaptive damage** i spowalnia o **50%** (ranged 25%) na **0,5 s**. **CD 7 s.**
- **Zasięg fali i siła slowa skalują się z rozmiarem gracza**, więc efekty powiększające postać wzmacniają Titanborn.
- Konflikt źródeł rozstrzygnięty: wyzwalaczem jest **on-hit z CD 7 s**, a nie „periodyczna” fala ani „następny auto atak”.
- Na tooltipie są statystyki: czas spędzony na max stackach i obrażenia przed mitygacją.

### Kleptomancy — powrót (Keystone) ✔ tooltip z gry PBE (`sources/screenshots/2026-12-09_kleptomancy_tooltip_pbe.png`)
- Usunięta w 9.23 (2019).
- Po użyciu umiejętności każdy z **2 następnych ataków w championów** ma szansę na losowy łup, w przeciwnym razie daje **5 golda**.
- Unikalna rzadka nagroda **Master Thief's Calling Card**: **−7%** ceny wszystkich itemów w sklepie **do końca gry**. Konflikt „do końca meczu” vs „na stałe” rozstrzygnięty: to to samo.
- **Kleptomancy NIE zastępuje Unsealed Spellbook.** Dev Riotu (GreaterBelugaWhale, Reddit, 9.12; `sources/screenshots/2026-12-09_reddit_riot_unsealed_spellbook.png`): Unsealed został wyłączony na PBE przez przypadek, bo klient nie mieści elegancko więcej niż 4 keystone'ów na stronę. Ma wrócić w **następnej aktualizacji PBE**. Docelowo Inspiration = Glacial Augment, **Unsealed Spellbook**, First Strike, Kleptomancy. W obecnych plikach PBE Unsealed nie ma, więc po odświeżeniu danych trzeba to sprawdzić.
- Inne łupy: Looted Oracle's Extract, Peering Farsight Ward, Pilfered Elixir of Force, Pilfered Health Potion, Pilfered Stealth Ward.

## Nowe itemy [Riot nazwy] / liczby [PBE]

| Item | Koszt | Staty | Efekt |
|---|---|---|---|
| **Gravescourge** (lethality) | 2500 | 50 AD, 15 lethality, 5% MS | Aktyw *Wraithcaller*: 2 Mistwraithy gonią championów do 6 s, slow **35%** + reveal do 4 s, CD **90 s**. Pasyw: każdy takedown = +5 MS wraithów na stałe; takedown na każdym wrogu = dodatkowy wraith. (Ducha Twin Shadows.) |
| **Lifebloom Crown** (AP) | 3000 | 80 AP, 20 AH, 10% omnivamp | >70% HP: +10–40 AP (od levela). Nadwyżka life steal, omnivampu i drainów zasila 1–4 Spring Faeries (od levela), każda do **100** tarczy bez limitu czasu. |
| **Fatetaker** (on-hit) | 3200 | 40% AS, 50 armora | Co **3.** trafienie on-hit w ten sam cel: **50–200** magic dmg (od levela), slow **30%** na 1 s, leczy **20–45%** zadanych obrażeń. (Slow przeniesiony z BotRK.) |

## Przerobione itemy

| Item | Zmiana |
|---|---|
| **Wit's End** | 3000 g, 35% AS, 50 MR, 200 HP. Pasyw *Pact of Mania*: on-hit magic dmg rosnące z levelem i brakującym HP (15–45 → max 45–75), ataki dają 7–15% bonus MS na 2 s. [PBE] |
| **Blade of the Ruined King** | traci slow co 3 ataki; on-hit 10% obecnego HP melee / 7% ranged [PBE, potwierdzone w grze] |
| **Terminus** | 35 AD, 35% AS, Light/Dark on-hit + penetracja na trafienie (szczegóły niżej, potwierdzone w grze) |
| **Riftmaker** | mini-rework statów i efektów, bez liczb |
| **Serpent's Fang** | więcej obrażeń przeciw tarczom (jedno źródło) |
| **Hextech Revolver** | wraca jako komponent 1200 g: 40 AP, 5% omnivamp (jedno źródło) |
| **Faelights** | usunięte w styczniu (zbyt dużo wizji) [Riot] |

Cel „on-hit overhaul”: championi on-hit mają mieć pełny build z itemów on-hit.

## Systemy / ranked
- **Ranked Rush** [Riot]: w styczniu widoczna ranga wszystkich → **Iron IV** (także Challenger), **MMR bez zmian**, „mocno zwiększone” LP za wygrane (brak liczb). Każda kolejka rankingowa daje **Timeless Tokens** → skiny **Timeless Victorious** (warianty starych Victorious, odblokowywane od razu).
- **TrueSkill2** w matchmakingu (testowany w normalach), smurfy szybciej trafiają na swoje MMR — „upcoming”, bez daty.
- **New Dawn** (wcześniej „League Next”): duża aktualizacja gry, nie sequel — nowy klient zintegrowany z silnikiem, odświeżony Summoner's Rift, zmiany runów / systemów przed grą. Pełna prezentacja w styczniu 2027, potem playtesty, premiera „później w 2027”. Cinematic sezonowy przeniesiony na premierę New Dawn.
- **ARAM: Mayhem** (styczeń): „overloaded” augmenty (np. większy ekwipunek, wyższy cap levela, 4. ranga ulta), głosowanie społeczności na powrót usuniętych augmentów.
- Tryb **Classic** wyłączony od 27.1.
- Artykuły nie piszą o zmianach w dżungli, petach, minionach, goldzie, XP ani obiektywach. Pliki PBE (stan 9.12) pokazują poniższe.

## Z plików gry PBE (datamine, 9.12.2026), czego nie ma w artykułach
Pełna lista: `data/derived/diff_live_vs_pbe.md`.
- **Wracają itemy z dochodem złota** (700 g, każdy +4 golda / 10 s): **Philosopher's Stone** (100% base HP regen, 50% base mana regen), **Heart of Gold** (200 HP), **Kage's Lucky Pick** (30 AP), **Avarice Blade** (15 AD).
- **Hextech Revolver** potwierdzony w plikach: 1200 g, 40 AP, 5% omnivamp. Teraz to komponent Riftmakera.
- **Riftmaker**: 3200 g, 70 AP, 300 HP, 10% omnivamp (bez AH). *Infinity*: po trafieniu championa przez 5 s (3 s dla DoT) co sekundę +0,7% obrażeń jako true dmg. *Void Infusion*: 2,5% bonus HP → AP.
- **Terminus**: 3200 g, 35 AD (było 30), 35% AS, **bez armora i MR**. Ataki naprzemiennie Light/Dark. Light: +40 obrażeń fizycznych on-hit i +15% armor pen na trafienie (max 30%). Dark: +40 obrażeń magicznych on-hit i +15% magic pen na trafienie (max 30%). **Te 15% dotyczy melee, ranged dostaje 10%** (mnożnik 0,667 w pliku; potwierdzone tooltipem na Ryze 9.12.2026). Rozstrzyga konflikt źródeł: jest i on-hit, i penetracja. Źródło procentów: [Spideraxe, 8.12.2026](https://x.com/Spideraxe30/status/2130422824775135742); reszta z plików PBE.
- **BotRK**: 3100 g, 12% LS, % HP dmg melee 9% → 10%, ranged 6% → 7%, **bez slowa** (przeniesiony do Fatetakera).
- **Serpent's Fang**: 60 AD (było 55), zamiast shield shred „więcej obrażeń w tarcze + leczenie z nadwyżki”.
- **Horizon Focus**: 95 AP (było 75), nowy efekt Focus (reveal innych wrogów w 1000 jedn. na 2 s).
- **Mikael's** 2500 g (150% base mana regen); **Rod of Ages** 4 AP / stack (było 3); **Doran's Shield** 90 HP (było 110), nowy regen; **Gluttonous Greaves / Immortal Path** omnivamp za takedown rozdzielony melee 0,6% / ranged 0,4%. **Spellslinger's Shoes** (20 flat + 8% magic pen) i **Immortal Path** (Greaves + 4% obrażeń powyżej 50% HP albo +12% leczenia i tarcz poniżej 50% HP) to buty z nagrody questu mid lane.
- **Pety dżunglowe** ✔ [Spideraxe](https://x.com/Spideraxe30/status/2130503923547193690): Scorchclaw — spalanie 5% → 7% max HP; Gustwalker — MS w kampie 1,5 s → 2,25 s; Mosstomper — tarcza 200–360 → **240–464** (w plikach: 240 na 1. levelu, od 11. levelu +28 / level; było 200 i +20).
- **Wardy** ✔ [Spideraxe](https://x.com/Spideraxe30/status/2130501825941876776): Stealth Ward — CD 210–90 → **180–90 s**, czas trwania 90–120 s (od levela). Farsight Alteration ma nowy reveal 800 jednostek na 2 s.
- **Questy ról** ✔ [Spideraxe](https://x.com/Spideraxe30/status/2130505217393205259), w plikach jako itemy 1200–1222 (`*_Lane` / 5 = punkty na 3 s):
  - Top: bonus XP z nagrody **11% → 13%**, punkty na linii co 3 s **1 → 1,6 (melee) / 1,2 (ranged)**.
  - Mid: punkty co 3 s **1 → 1,5**.
  - Bot: punkty co 3 s **1 → 1,5**; bonus złota z miniona **2 → 1**, z cannona **2 → 3**.
  - Jungle: nagroda za quest **nie daje już bonusu MS**. Według Spideraxe'a. W plikach itemy nagród dżungli 1209–1211 się zmieniły, ale w polach, których skrypt nie porównuje.
- **Runy**: First Strike daje 5 golda (było 10), +9% obrażeń (było 7%), gold z obrażeń 30% melee / 20% ranged (było 50/35%). Second Wind ✔ [Spideraxe](https://x.com/Spideraxe30/status/2130502393582563472): do 15 (melee) / 10 (ranged) HP zależnie od brakującego HP + 2,5% brakującego HP (było 4%) przez 8 s (było 10 s).
- **Riftmaker** ✔ [Spideraxe](https://x.com/Spideraxe30/status/2130421438033097028): zgodny z plikami (patrz wyżej).
- **Illaoi** ✔ [Spideraxe](https://x.com/Spideraxe30/status/2130507225298825322): obrażenia macek 9–180 → **9–160** (z levelem) + nowe **3% bonus HP** (w plikach: `IllaoiQ` → `TentacleDamageTotal`).
- **Kleptomancy**: w obecnych plikach PBE Inspiration ma Glacial Augment, First Strike, Kleptomancy, a Unsealed Spellbook brakuje. Według deva Riotu to **pomyłka**, Unsealed wróci w następnej aktualizacji (patrz sekcja Runy). **Titanborn** to 4. keystone Resolve.
- **Staty bazowe**: bruiserzy z topu dostają więcej HP/AD per level (Aatrox, Cho'Gath, Mundo, Nasus, Sett, Trundle, Yorick, Zaahen: +5 HP i +0,1 AD/lvl) albo armor/MR per level (Fiora, Gangplank, Gwen, Irelia, Jax, Riven, Tryndamere, Yasuo, Yone: +0,3 armor, +0,1 MR/lvl).
- **Miniony, potwory, krzywa XP, czasy śmierci, fale**: w plikach PBE brak zmian względem live (na dziś).

## Patch 26.24 (live od 9.12.2026) — skrót
- Buffy: Akshan, Ivern, Kennen, Neeko, Nocturne, Rumble, Ryze, Vayne, Ziggs.
- Nerfy: Briar, Darius, Ekko, Kai'Sa, Leona, Shaco, Wukong, Xayah.
- Itemy: Iceborn Gauntlet AH 15 → 20.
- Szczegółowe liczby: oficjalne noty https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/ (dane live w `data/` już je zawierają).

## Źródła
- [GameRiv — nowe itemy i runy 2027](https://gameriv.com/lol-season-2027-new-items-runes) (jedyne źródło liczb, z PBE)
- [Esportnow — Season 1 2027 changes](https://esportnow.gg/lol/news/league-of-legends-season-1-2027-changes)
- [Insider Gaming — Preseason 2027](https://insider-gaming.com/league-of-legends-preseason-2027-update-revealed/)
- [Inven Global — Iron IV reset](https://www.invenglobal.com/articles/28675/league-of-legends-2027-season-to-start-all-players-in-iron-iv)
- [LoL Wiki — VPBE](https://wiki.leagueoflegends.com/en-us/VPBE)
- [Hexgate — 26.24 patch notes](https://hexgate.app/patch-notes/26-24/)
- nerfplz.com — zablokowane (403), nieprzeczytane.
