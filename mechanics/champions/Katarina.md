# Katarina: mechaniki do zamodelowania (PBE 27.1)

**Dane:** `data/normalized/pbe/champions/Katarina.json`.
**Przeliczone wzory i tooltipy:** `reports/pbe/champions/Katarina.md` (generowane).

**Status:** ✔ = z plików gry PBE (ufamy im), 📖 = z wiki (live; czasy i zachowania, których Riot zwykle nie zmienia), ❓ = mechanika do sprawdzenia w Practice Tool (`verification/PRACTICE_TOOL_TESTS.md`).

## Staty i atak

- ✔ HP 672 (+108), AD 58 (+3,2), armor 32 (+4,7), MR 32 (+2,05), MS 335, zasięg 125 (melee). Brak zasobu.
- ✔ AS bazowy 0,658, ratio 0,658, +2,74%/lvl.
- ✔ Windup **15%** czasu ataku (0,3 + `mAttackDelayCastOffsetPercent` −0,15): 0,228 s przy bazowym AS, zmierzone 0,229 s (G2). `spellCastTime 0,325` z danych **nie** jest windupem.
- ✔ Windup skraca się z AS w pełni (G2b: 0,097 s przy 1,552 AS).
- Adaptive: AP (`adaptiveApWeight 1`).

## Pasywka: Voracity

- ✔ Zabójstwo lub asysta championa, któremu Katarina zadała obrażenia w ciągu 3 s (`ResetWindow`), skraca CD wszystkich jej umiejętności, także R, o 15 s (`ResetCDR`; ✔ A55).
- ✔ **Sztylet:** podniesienie sztyletu zadaje obrażenia magiczne w promieniu 340 (`DaggerRadius`):
  - `TotalDamage` = tabela per level (68 → 257 od lvl 1 do 18) + 60% bonus AD + AP × (70% / 80% od lvl 6 / 90% od lvl 11 / 100% od lvl 16).
- ✔ Sztylet leży 4 s (`DaggerDuration`).
- ✔ Podniesienie sztyletu nakłada **on-hit w 100%** (K1: 95 + 24 z Wit's Endem = 119). Na lvl 6 bez itemów sztylet zadaje 95,65.

## Q: Bouncing Blade

- ✔ 80/115/150/185/220 + 40% AP, magiczne. Odbija się do 2 kolejnych celów (`MaxBounces`). CD 11/10/9/8/7. Cast 0,25 s, pocisk 1600.
- ✔ Odbicie między celami: 0,15 s (`KatarinaQMis.travelTime`). Pierwszy rzut: pocisk 1600 jednostek/s, zasięg 625.
- ✔ Sztylet ląduje **1,0 s** po trafieniu pierwszego celu (`KatarinaQDaggerArc.travelTime`), ~350 jednostek za celem (`BounceOffset`). 📖 Wiki: 1,023 s.

## W: Preparation

- ✔ Podrzuca sztylet. +50–90% MS malejące przez 1,25 s. CD 15/14/13/12/11.
- ✔ Sztylet ląduje po **1,25 s** (`KatarinaWDaggerArc.travelTime`). Cast bez czasu castu.

## E: Shunpo

- ✔ 20/30/40/50/60 + 40% AD + 25% AP, magiczne. CD 12/11/10/9/8.
- ✔ Podniesienie sztyletu skraca CD E o 78–96% zależnie od levelu (84% na lvl 6, zweryfikowane).
- 📖 Cast 0,15 s, zasięg 725 (775 do sztyletu). **Resetuje timer ataku** (✔ w danych: tag `Trait_AttackReset`; zasady resetu: `combat_formulas.md` §2.4). Priorytet celu: sztylet > champion > inne jednostki.
- ✔ E nakłada on-hit (tooltip: „The strike Applies On-Hit Effects”). E bez kosztu.
- ✔ Zweryfikowane w grze: 48 obrażeń na lvl 6 bez itemów, CD 11,11 s przy 8 AH, redukcja CD po sztylecie 84%.

## R: Death Lotus

- ✔ Kanał 2,5 s (`Duration`), 6 noży/s (`TicksPerSecond`, co 0,166 s) w maksymalnie 3 najbliższych championów, czyli **15 noży na cel**. Promień 550, nóż leci 2400 jednostek/s.
- 📖 Bez czasu castu, wymaga championa w promieniu 500. Queue threshold 0,25.
- ✔ Każdy nóż zadaje:
  - **magiczne** `DamageCalc` = 25/37,5/50 + 19% AP,
  - **fizyczne** `ADDamageCalc` = **16% × (1 + 3,125 × bonus AS) × bonus AD**.
- ✔ Każdy nóż nakłada **on-hit z efektywnością 25/30/35%** (`OnHitRatio`) i Grievous Wounds 40% na 3 s. CD 75/60/45.
- ✔ **Bonus AS we wzorze to ułamek** (G1, 2026-12-09): 40 bonus AD i 40,82% bonus AS → 36,411% bonus AD = 15 na nóż.
- ✔ Tooltip PBE: R nakłada **on-hit i on-attack** z 25% skutecznością, nie krytuje i nie daje life stealu.
- ✔ K2: Wit's End, BotRK (10% obecnego HP × 25%) i Fatetaker (co 3. nóż, 50 × 25%) działają w 25%. Terminus przełącza Light/Dark i stackuje się od noży.
- ✔ **Część fizyczna trafia 16 razy, a magiczna i on-hit 15 razy** (K2b: z B. F. Sword total 512 = 15 × 25 + 16 × 8,56; tooltip mówi 15 × i jest tu nieścisły). Do zapisania w karcie zachowania R.
- Symulacja: R to kanał. Przerwanie (ruch, E, Flash) kończy R. W trybie burst trzeba zdecydować, ile noży trafia.

**Testy w grze:** `verification/CHAMPION_TESTS.md` (K3–K10).

## Klasyfikacja trafień (do kitu, ✔ K3–K9, 2026-12-10)

| Trafienie | Tagi | On-hit | Przy ataku | Uwagi |
|---|---|---|---|---|
| sztylet (P) | ActiveSpell, AOE | 100% | nie (✔ K3) | osobne trafienie od E (✔ K4); odpala Liandry, ale nie daje stacku Shojin (✔ K5), Shojin go wzmacnia (tooltip) |
| E | ActiveSpell | 100% | nie (✔ K3) | resetuje atak |
| nóż R | ActiveSpell, AOE, Periodic | 25% | tak, liczniki w pełni (✔ K3, K6) | `procScale` 0,25: efekty z listy wiki (Luden's, Liandry, Blackfire, Alternator, Scout's, Scorch) odpalone przez nóż zadają 25% (✔ K7, bug); runy nie (✔ K10: Electrocute 125, kometa) |

- **Część fizyczna R:** 16 noży, magiczna 15. Dodatkowy nóż fizyczny pada razem z pierwszym (✔ K9: 25 + 2 × 10,875 = 47, razem 549).
- **Windup po podniesieniu sztyletu** jest ~5 klatek (~0,035 s) dłuższy (I11, K8). Nie modelujemy tego: to zapewne animacja podniesienia, a zysk jest mały.


## Kit w silniku

`engine/src/combat/kits/Katarina.ts`, testy `engine/tests/katarina.test.ts` i `engine/tests/modes.test.ts`. W domyślnym Burst **E W AA Q R E AA** oba E trafiają. Katarina podnosi W podczas R, następnie skacze na leżący sztylet z Q i trafia też samym E.

W [K11](../../verification/cases/combat/2026-12-13_katarina_k11.json) widać tylko +110 przy drugim skoku. Wariant **(dagger only)** ma wyłączone trafienie drugim E. Dla 18 AP odtworzonych z obrażeń Q i R kalkulator daje 997,63, a w grze widać 998. [K12](../../verification/cases/combat/2026-12-13_katarina_k12.json) pokazuje osobne trafienia E i sztyletu.

W Custom wystarczy kliknąć **Q → E**. E preferuje sztylet Q, czeka na pierwsze trafienie Q i pozwala od razu dołożyć AA po czasie castu E. Dobrowolny kiting po takim skoku czeka do lądowania sztyletu. Wymuszone podejście lub zmiana pozycji może uniemożliwić podniesienie. **Target only** pomija sztylet, a wyłączenie **Shunpo hits the enemy** przy skoku na sztylet wyłącza obrażenia samego E. **Walk to dagger** służy do ręcznego zebrania pozostawionego sztyletu i zakłada, że jest osiągalny.

| Co | Jak w silniku | Skąd |
|---|---|---|
| Sztylet Q | ląduje 1,0 s po trafieniu pierwszego celu | ✔ dane (`KatarinaQDaggerArc`) |
| Sztylet W | ląduje 1,25 s po W | ✔ dane |
| Podniesienie | W zbiera się w miejscu rzucenia również podczas AA, castu lub R. Akcja `pickup` czeka na lądowanie. P trafia w n celów, nakłada on-hit 100% i skraca CD E. | ✔ K1, K4, K11 |
| Sztylet znika | 4 s po wylądowaniu | ✔ dane |
| Q | cast 0,25 s, pocisk 1600, odbicia co 0,15 s, max 3 cele | ✔ dane, 📖 |
| E | obrażenia i mrugnięcie przed castem 0,15 s (CD liczony od razu); idzie do sztyletu, jeśli jakiś jest (także w powietrzu), inaczej do celu; reset ataku, chyba że E zabiło cel | 📖 Notes |
| R | kanał 2,5 s, nóż co 1/6 s, max 3 cele; każdy nóż to osobne trafienie: fizyczne (pierwszy nóż 2×), potem magiczne z on-hit i on-attack wg `OnHitRatio` | ✔ K2b, K3, K6, K9; 📖 |
| R przerwane | param `knives` (ile noży przed przerwaniem); CD od końca kanału | `combat_formulas.md` §4.1 |
| R a „raz na cast” | każdy nóż osobno: stack Shojin za nóż, 4 stacki bardzo szybko | ✔ A56 |
| Voracity | takedown championa: −15 s do CD Q, W, E i R | tooltip, 📖, ✔ A55 |

Pozycję sztyletu Q przybliżamy jako bliską celowi. Przyjmujemy, że można wybrać go dla E od pierwszego trafienia Q. K11 dotyczy skoku na już leżący sztylet. Model pomija dłuższy windup po sztylecie (K8), MS z W i Grievous Wounds.

## Miniony

- Podniesienie sztyletu nakłada on-hit tylko na championów (📖 wiki: „apply on-hit effects to enemy champions hit"). Minion dostaje same obrażenia sztyletu (klasa trafienia `P:minion`). Pomiar K1 dotyczył kukły, czyli celu traktowanego jak champion. Na minionie niesprawdzone w grze.
- Potwory i pozostałe cele bez zmian: on-hit jak dotąd.
