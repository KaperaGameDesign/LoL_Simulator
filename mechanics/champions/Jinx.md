# Jinx: mechaniki do zamodelowania (PBE 27.1)

**Dane:** `data/normalized/pbe/champions/Jinx.json`.
**Przeliczone wzory i tooltipy:** `reports/pbe/champions/Jinx.md` (generowane).

**Status:** ✔ = z plików gry PBE (ufamy im), 📖 = z wiki (live, wiki.leagueoflegends.com/en-us/Jinx, 2026-12-09), ❓ = ogólna mechanika do sprawdzenia w Practice Tool.

## Staty i atak

- ✔ Ranged ADC, zasób: mana.
- ✔ AS bazowy 0,625, ratio 0,625.
- ✔ Windup z danych:
  - minigun: `mAttackCastTime 0,28333 / mAttackTotalTime 1,6` = **17,7%**;
  - rakiety (`JinxQAttack`): `0,27 / 1,6` = **16,875%** (to ta liczba z wiki).
- ✔ Pociski: minigun 2750 jednostek/s, rakiety 2000 (✔ J5: lot rakiety ~1,5× dłuższy).

## Pasywka: Get Excited!

- ✔ Zabójstwo lub zniszczenie (champion, epicki potwór, budowla) w ciągu 3 s od zadania obrażeń daje:
  - +175% MS malejące przez 6 s,
  - **+25% AS na 6 s, do 5 stacków.** Pierwszy stack daje każde z tych zdarzeń; kolejne tylko takedowny (także asysty) na championach (tooltip PBE, 📖 wiki).
- ✔ Buff trwa 6 s (`BuffDuration`), MS zanika (`MSDecayRate 0,875`).
- 📖 Wiki podaje 25% całkowitego AS na stack, do 125% i limit AS 90 na czas buffa. ✔ T1 i J4 potwierdzają mnożnik ×1,25 dla jednego stacka na minigunie oraz na rakietach po karze (1,083 → 1,354). Kolejnych stacków nie mierzono.

## Q: Switcheroo!

- ✔ Zmiana broni, CD 0,9 s. Na osi czasu wiersz „Form” pokazuje broń w każdej chwili walki (ikony Pow-Pow i Fishbones z gry: `Jinx_Q2`, `Jinx_Q1`), a paleta rotacji pokazuje broń po ostatnim kroku.
- ✔ **Minigun:** ataki dają AS na 2,5 s, do 3 stacków, maksymalnie +30/55/80/105/130% łącznie (`MinigunAttackSpeedMax`).
- ✔ **Rakiety:**
  - 110% AD (`RocketTAD`) obrażeń fizycznych w celu i w promieniu 250,
  - +100–200 zasięgu,
  - 20 many za atak,
  - bonusowy AS skaluje się o 10% słabiej (`RocketASPDPenalty`).
- 📖 Minigun (Rev'd up): stack na 2,5 s, odświeżany atakami, max 3; stacki wygasają po jednym (✔ A53: 2,5 s po ostatnim ataku minigunem spada jeden, potem kolejny co 2,5 s). Pierwszy stack 15–65%, kolejne po 50% tego.
- 📖 Rakiety: **tracą 10% bonusowego AS** (bonus AS × 0,9). Tylko pierwszy atak rakietą po zmianie korzysta z Rev'd up. Splash bez on-hit i life stealu, kryt 220% AD.
- ✔ **Stack Rev'd up wchodzi przy wypuszczeniu pocisku** (J1), czyli na końcu windupu.
- ✔ **Zmiana broni nie rusza timera ataku** (J2): ani go nie resetuje, ani nie opóźnia, w obie strony.
- ✔ **Rev'd up przy rakietach** (J3):
  - po przełączeniu AS się nie zmienia;
  - przy wypuszczeniu pierwszej rakiety Rev'd up przestaje działać i wchodzi kara 10% (2,28 → 1,95 = 0,625 × (1 + 0,9 × 2,348));
  - samo przełączenie nie usuwa stacków: wygasają dalej po swoim czasie, tak samo jak przy minigunie (✔ A54); po powrocie na minigun te, które zostały, działają od razu.
- Otwarte (J5): minigun strzelał ~2% szybciej, niż wynika z AS w panelu. Nie wiadomo też, czy zmiana AS w trakcie ataku skraca jego timer; silnik bierze AS z początku ataku.

## W: Zap!

- ✔ 10/60/110/160/210 + 140% AD, fizyczne. Slow 40–80% na 2 s. Koszt 40–60, CD 8/7/6/5/4.
- 📖 Cast = max(0,4; 0,6 − 0,08 × bonus AS), liniowo (wiki: −0,02 za każde 25% bonusowego AS, minimum przy 250%; dane: `JinxLowEndWCastTime 0,4`, `JinxWASpeedCastTimeScalarPerHundrethSecond 0,08`). Pocisk 3300, zasięg 1500.

## E: Flame Chompers!

- ✔ 90/140/190/240/290 + 100% AP, magiczne. Root 1,5 s. Uzbrajają się po 0,5 s i trwają 5 s. Koszt 90, CD 24/20,5/17/13,5/10.

## R: Super Mega Death Rocket!

- ✔ Obrażenia fizyczne rosną przez pierwszą sekundę lotu, od `DamageFloor` do `DamageMax`:
  - `DamageFloor` = 20/35/50 + 12% bonus AD,
  - `DamageMax` = 200/350/500 + 120% bonus AD,
  - dodatkowo **25/30/35% brakującego HP celu** (`PercentDamage`).
- ✔ Obrażenia w obszarze (400) wynoszą 80%. Limit przeciw potworom 1200. Cast 0,6 s, pocisk 1700. CD 85/65/45.
- 📖 Obrażenia bazowe rosną 10% → 100% z przebytą odległością, maksimum po 1500 jednostkach (~0,85 s). Prędkość 1700, po 1350 jednostkach 2200.
- 📖 **Procent brakującego HP jest zawsze pełny** (nie rośnie z odległością). Splash: 80%.

**Testy w grze:** `verification/CHAMPION_TESTS.md` (J1–J6, zrobione 2026-12-10).

## Kit w silniku

`engine/src/combat/kits/Jinx.ts`, testy `engine/tests/jinx.test.ts` (2026-12-10). Staty AS (Rev'd up, kara rakiet, Get Excited!) są w karcie `effects/champions/Jinx.json`, kit ustawia ich stan.

| Co | Jak w silniku | Skąd |
|---|---|---|
| Minigun | stack Rev'd up przy wypuszczeniu pocisku, max 3; bez stacków, dopóki Q nie jest nauczone | ✔ J1, 📖 |
| Wygasanie Rev'd up | po 2,5 s bez ataku minigunem spada jeden stack, kolejne co 2,5 s, przy obu broniach | ✔ A53, A54 |
| Rakiety | 110% AD, windup 16,875%, pocisk 2000, 20 many przy wypuszczeniu; pierwsza rakieta ma jeszcze AS z Rev'd up, jej wypuszczenie włącza karę | ✔ dane, ✔ J3 |
| Splash rakiet | na pozostałe cele (param `targets`), obrażenia jak przed redukcją na głównym celu, tagi Proc + AOE, bez on-hit i life stealu | 📖 Notes |
| Runaan + rakiety | Bolt dziedziczy mnożnik rakiety, zadaje 60% jej obrażeń i eksploduje. Dodatkowe wybuchy mogą trafić główny cel. Tylko bezpośredni bolt nakłada on-hit. | ✔ [J7](../../verification/CHAMPION_TESTS.md#wyniki) dla rozkładu obrażeń. On-hit i geometria wybuchów pozostają założeniami. |
| Q | przełącznik bez castu (nie uzbraja Spellblade), CD 0,9 s bez haste, timer ataku bez zmian | 📖 Notes, ✔ J2 |
| W | cast max(0,4; 0,6 − 0,08 × bonus AS), pocisk 3300, slow | 📖 |
| E | bez castu; wybuch 0,9 s po rzucie (0,4 lądowanie + 0,5 uzbrojenie; param `delay`), root 1,5 s, obszar | 📖 |
| R | cast 0,6 s, lot 1700 → 2200 po 1350 jednostkach; bazowe obrażenia rosną liniowo do 1500 jednostek; % brakującego HP zawsze pełny, liczony dla każdego celu osobno; pozostałe cele 80% | 📖 (tooltip PBE mówi „przez pierwszą sekundę lotu”; przyjęta wiki) |
| Get Excited! | zabójstwo championa (trigger `takedown`) dodaje stack na 6 s, max 5 | tooltip, 📖 |

Nie modelujemy: MS z pasywki, przełączania Q w trakcie windupu.
