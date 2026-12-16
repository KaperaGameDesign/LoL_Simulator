# Mechaniki — indeks

Tool jest pisany pod **PBE / sezon 2027**. Opisy systemów (ekonomia, dżungla, wzory walki) pochodzą z wiki i not patchy dla live 26.24. Na PBE obowiązują tak samo, z wyjątkami:
- **zmienione na PBE:** pety dżunglowe (Scorchclaw: spalanie 5% → 7%, Gustwalker: MS w kampie 1,5 → 2,25 s, Mosstomper: nowy wzór tarczy), Stealth Ward (90–120 s, ładowanie 180 s), Farsight Alteration, First Strike, Second Wind, Doran's Shield. Szczegóły w `../data/derived/diff_live_vs_pbe.md`.
- **bez zmian na PBE** (sprawdzone w plikach): krzywa XP, czasy śmierci, fale minionów i ich skalowanie, staty bazowe minionów i potworów.
- **questy ról zmienione na PBE** (top XP 13%, więcej punktów dla top/mid/bot, bot: złoto z miniona 1 i z cannona 3, jungle bez bonusu MS): patrz `../season-2027.md`. Opis w `economy_minions_gold_xp_turrets.md` to wartości live.
- **nie da się sprawdzić w plikach** (skrypty mapy, wartości kampów): zakładamy brak zmian, dopóki noty 27.1 albo test na PBE nie pokażą inaczej.

| plik | zawartość | źródło |
|---|---|---|
| [combat_formulas.md](combat_formulas.md) | wzrost statów, attack speed, **anatomia ataku** (windup, anulowanie animacji, resety ataku), armor/MR/penetracja/lethality, crit, on-hit, AH → CD, tenacity, slowy, MS, leczenie/GW/vamp, czasy śmierci, EHP (po angielsku) | wiki + noty patchy; reguły ✔ PBE potwierdzone w grze |
| [items_runes.md](items_runes.md) | logika itemów, run i shardów, której nie ma w danych (stacki, walka z championem); to, co zmienia staty, jest w kartach `../effects/` | testy w grze + tooltipy |
| [economy_minions_gold_xp_turrets.md](economy_minions_gold_xp_turrets.md) | miniony (fale, staty, gold, XP), krzywa XP, gold (pasywny, killi, bounty, support quest), wieże i plating, **questy ról (26.1)** | wiki + noty 26.1–26.24 |
| [jungle_pets_objectives.md](jungle_pets_objectives.md) | kampy (spawny, respawny, staty, gold, XP), buffy, Smite, **pety dżunglowe**, Void Grubs, Herald, smoki i soule, Elder, Baron, Faelights | wiki + noty 26.x |
| [datamined_sr_constants.md](datamined_sr_constants.md) | krzywa XP, XP za killa, podział XP z minionów, czasy śmierci, skład fal minionów i ich skalowanie — wprost z `map11.bin` | pliki gry (live + PBE) |
| [champions/](champions/) | mechaniki championów w silniku (Katarina, Xerath, Jinx, [Ezreal](champions/Ezreal.md)) | pliki gry PBE, wiki, testy w grze |

## Najważniejsze zmiany 2025–2026, które psują stare wzory i stare toole
- **Cap attack speed = 3.003** (od 25.S1.3), nie 2.5.
- **Bazowy crit = 200%** (od 26.01), Infinity Edge daje +30%.
- **Lethality jest płaska** (bez skalowania z levelem, od 14.1).
- **Wzmocnienia obrażeń sumują się** (26.09), a redukcje nadal mnożą (✔ PBE, test A2).
- **Mnożniki „total attack speed”** (Jinx P, Bel'Veth, Taric) mnożą cały AS, ale nie liczą się do bonusowego AS (✔ PBE).
- **Sezon 2026 (26.1)**: usunięte **Atakhan, Blood Roses i Feats of Strength** (First Blood +100 g, pierwsza wieża +300 g wróciły). Baron znów o 20:00. Weszły **questy ról** (np. top dostaje level 19–20, mid dostaje upgrade butów). Przebudowane wieże i plating. Kampy spawnują o 0:55 / 1:07. Smite 600/1000/1400, pety ewoluują przy 15/35 treatach.

## Jak traktować źródła
- **Pliki gry PBE (`data/normalized`, `data/cdragon`) mają pierwszeństwo** dla wartości, które są w nich wprost: staty championów, itemy, DataValues spelli, krzywa XP, czasy śmierci, fale minionów.
- **Wyjątek: potwory dżungli.** Ich `CharacterRecord` nie odpowiada wartościom w grze (skrypty mapy je nadpisują), więc dla kampów wiki i noty patchy są pewniejsze.
- **Czasy na wiki** (live) są zwykle o ~0,025 s dłuższe niż w plikach (1,023 vs 1,0; 0,528 vs 0,5; 0,627 vs 0,6), pewnie przez pomiar w grze z opóźnieniem serwera. Używamy wartości z plików.
- Pliki gry zawierają też **pozostałości** (Atakhan, Chemtech/Hextech drake, stare configi trybów). Obecność w plikach nie oznacza, że coś jest w grze.
- Każdy plik ma na końcu sekcję otwartych pytań i konfliktów. Najważniejsze:
  - start ładunków Smite (0:45 vs 0:48);
  - dokładne wartości Hand of Baron między dwuminutowymi punktami tabeli;
  - spadek odporności wież zewnętrznych;
  - kara za miniony spoza własnej linii dla top/bot;
  - progi bounty (Riot ich nie publikuje);
  - odstęp fal po 14:00 (wiki: 25 s / 20 s, config: stałe 30 s, prawdopodobnie zmieniane skryptem).
