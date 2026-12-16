# Model danych toola

> Ten dokument opisuje, **jak są zbudowane dane**, z których korzysta silnik, i **gdzie co zmieniać**.
> Plan całego toola jest w `TOOL_PLAN.md`. Zasada weryfikacji (czemu ufamy, co testujemy w grze): `verification/PRACTICE_TOOL_TESTS.md`. Ostatnia aktualizacja: 2026-12-09.

## 1. Warstwy

```
[A] data/cdragon/<pbe|live>/       surowe pliki gry (CommunityDragon)       ← scripts/fetch_data.py
        │
        ▼  scripts/normalize.py
[B] data/normalized/<pbe|live>/    znormalizowane dane (JSON)                ← NIE edytować ręcznie
        │
        ▼  engine/src/*.ts
[C] silnik: staty → wzory → tooltipy → (później) symulacja walki i optymalizacja
        ▲
        │  ręczna wiedza, której nie ma w plikach gry:
        ├─ verification/cases/*.json     wartości odczytane w grze (testy zgodności)
        ├─ mechanics/champions/*.md      opis mechanik championów + pytania do testów
        └─ behaviors/ (planowane)        karty zachowań efektów (wyzwalacze, stacki, ICD)
```

**Zasada utrzymania:** wszystko, co da się wyciągnąć z plików gry, jest generowane skryptem. Ręcznie dopisujemy tylko wiedzę, której w plikach nie ma: logikę efektów i wyniki testów w grze. Dzięki temu po patchu wystarczy uruchomić skrypty, a ręczne pliki zmieniają się tylko wtedy, gdy Riot zmieni **działanie** efektu.

## 2. Odświeżenie po patchu / aktualizacji PBE

```powershell
python scripts/fetch_data.py --no-splash      # [A] pobiera nowe pliki
python scripts/derive_data.py                 # zestawienia i diff live vs PBE
python scripts/normalize.py pbe               # [B]
cd engine; npm test; npm run report           # testy zgodności z grą + raport jakości
```

Co sprawdzić po odświeżeniu:

1. `npm test`: jeśli któryś test z `verification/cases` przestał przechodzić, Riot zmienił liczby. Potwierdzamy w grze i aktualizujemy przypadek testowy.
2. `reports/pbe/quality.md`: czy nie pojawiły się nowe nieobsługiwane części wzorów albo brakujące wartości.
3. `data/derived/diff_live_vs_pbe.md`: co się zmieniło.

Wymagania: Python 3.10+ z pakietem `xxhash` (`pip install xxhash`), Node.js 22.6+. Silnik nie ma żadnych zależności npm.

## 3. Pliki w `data/normalized/<label>/`

| Plik | Zawartość |
|---|---|
| `meta.json` | wersja danych, słowniki: `statEnum` (numer statu → nazwa + pewność), `itemStatFields` (pole itemu → stat), `typeAliases`, liczniki |
| `items.json` | itemy SR (ID < 10000), klucz = ID |
| `runes.json` | `styles` (ścieżki → sloty → ID run) i `perks` (runy) |
| `champions.json` | indeks: staty bazowe, atak, nazwy skilli |
| `champions/<Alias>.json` | pełne dane championa |
| `strings.json` | teksty EN potrzebne do tooltipów (klucz małymi literami → tekst) |
| `unresolved.json` | nazwy, które nadal są haszami (`names`) i nieznane typy części wzorów (`partTypes`) |

### Konwencje

- **Procenty są ułamkami:** `0.35` = 35%. Wyjątek: wartości, które Riot zapisał jako liczby całkowite (np. `ASBuff: 25` u Jinx). Nazwa i tooltip mówią, jak je czytać (np. `@ASBuff@%`).
- **Tablice per rank skilla:** `dataValues`, `cooldown`, `cost`, `castRange` mają **indeks = rank**. Indeks 0 to „rank 0” (zwykle nieużywany), Q rank 1 to `[1]`.
  - W surowych plikach `mana` ma 6 pozycji liczonych od ranku 1, a `cooldownTime` i `DataValues` mają 7 pozycji z rankiem 0. Normalizator dopisuje 0 na początku kosztów, żeby wszędzie było `[rank]`. ✔ Potwierdzone w grze (G3, Xerath Q).
- **Itemy i runy:** `dataValues` to pojedyncze liczby (bez ranków).
- **Staty championa:** `{ base, perLevel }`. Wartość na levelu: `base + perLevel × (n−1) × (0.7025 + 0.0175 × (n−1))`, gdzie n = level (zweryfikowane).
- **Attack speed:** `base` (ataki/s), `ratio` (mnoży bonusowy AS), `perLevelPercent` (bonusowy AS z levelu, w %).
- **Nadpisania trybów** (Arena, ARAM itd.) są pomijane. Dane dotyczą wyłącznie Summoner's Rift.

### Item (`items.json`)

| Pole | Znaczenie |
|---|---|
| `stats` | staty pod nazwami silnika (`ad`, `ap`, `hp`, `attackSpeed` jako ułamek, `lethality`…) |
| `dataValues` | nazwane wartości efektów (`SlowAmount`, `OnHitDamage`…). ⚠️ Mogą zawierać **nieaktualne pozostałości** (np. Cosmic Drive `MovespeedToGrant: 40`, w grze 20). Wiarygodne jest to, czego używa wzór albo tooltip. |
| `calculations` | wzory (drzewa, opis w pkt 4) |
| `effectAmount` | stary system `@Effect1Amount@` (jedna wartość na efekt) |
| `tooltip.key` | klucz szablonu tooltipu w `strings.json` |
| `from` / `to` / `price` / `inStore` / `requiredLevel` / `specialRecipe` | sklep i receptury |
| `shopSR` | item jest w sklepie Summoner's Rift (klient pokazuje go w zestawach itemów, ID 4-cyfrowe); razem z `inStore` filtruje listę itemów w aplikacji |

### Champion (`champions/<Alias>.json`)

| Pole | Znaczenie |
|---|---|
| `stats` | staty bazowe i przyrosty, zasób (`resource.type: null` = brak zasobu), AS, zasięg, MS |
| `attack` | sloty ataków: `mAttackCastTime` / `mAttackTotalTime` (windup% = cast / total) albo `mAttackDelayCastOffsetPercent` (windup% = 0,3 + offset; ✔ Katarina 15%, G2). Liczy `attackTiming()` w `engine/src/stats.ts`. |
| `attackSpells` | spelle ataków podstawowych (czasy castu itd.) |
| `spells.{P,Q,W,E,R}` | `root` = główny spell, `spells` = **wszystkie** sub-spelle zdolności (pociski, znaczniki, drugie formy) |
| spell: `dataValues`, `calculations`, `cooldown`, `cost`, `castRange` | jak wyżej, indeks = rank |
| spell: `mCastTime`, `mChannelDuration`, `mCantCancelWhileWindingUp`… | czasy castu i kanału z plików (ufamy im) |
| spell: `missile` | `speed` (pocisk o stałej prędkości) albo `travelTime` (pocisk o stałym czasie lotu, np. sztylety Katariny 1,0 / 1,25 s, R Xeratha 0,6 s) |
| spell: `mSpellTags` | tagi spella z gry. `Trait_AttackReset` = skill resetuje timer ataku (84 championów, np. E Katariny, E Fiory, Q Vayne). Wiki zna kilka wyjątków, w których tag i zachowanie się różnią; lista w `mechanics/combat_formulas.md` §2.4 |

## 4. Wzory (`calculations`)

Wzór to drzewo. Korzeń to `GameCalculation`, czyli suma części `mFormulaParts`, opcjonalnie pomnożona przez `mMultiplier`, a dla postaci ranged dodatkowo przez `mRangedMultiplier`. Pola wyświetlania: `mDisplayAsPercent`, `mPrecision`.

| Typ części | Znaczenie | Status |
|---|---|---|
| `NumberCalculationPart` | stała `mNumber` | ✔ |
| `NamedDataValueCalculationPart` | wartość `mDataValue` z `dataValues` (dla skilli: wg ranku) | ✔ |
| `StatByCoefficientCalculationPart` | `mCoefficient × stat` | ✔ |
| `StatByNamedDataValueCalculationPart` | `dataValue × stat` | ✔ |
| `StatBySubPartCalculationPart` | `(pod-wzór) × stat` | ✔ |
| `AbilityResourceByCoefficientCalculationPart` | `współczynnik × mana` | ✔ (Seraph) |
| `ByCharLevelInterpolationCalculationPart` | liniowo od lvl 1 do 18: `start + (end − start) × (lvl − 1) / 17` | ✔ (Wit's End) |
| `ByCharLevelBreakpointsCalculationPart` | progi levelowe (zasady w `engine/src/formula.ts → breakpoints`) | ✔ (Fatetaker, Lifebloom) |
| `ByCharLevelFormulaCalculationPart` | tabela wartości per level (`values[level]`) | ✔ (pasywka Katariny) |
| `SumOfSubPartsCalculationPart` / `ProductOfSubPartsCalculationPart` | suma / iloczyn | ✔ |
| `ClampSubPartsCalculationPart` | ograniczenie z dołu i z góry | ✔ (rzadkie) |
| `GameCalculationModified` | inny wzór × mnożnik | ✔ |
| `GameCalculationConditional` | wzór zależny od warunku (melee/ranged, buff) | ✔ dla melee/ranged i buffów |
| `CalculationReferencePart` (`{f3cbe7b2}`) | wartość innego wzoru | ✔ |
| `BuffCounter*` | × liczba stacków buffa (silnik dostaje ją z kontekstu) | ✔, liczba stacków pochodzi z symulacji |
| `EffectValueCalculationPart` | stary `EffectNAmount` | ✔ |
| `CooldownMultiplierCalculationPart` | `100 / (100 + AH)` | ✔ do sprawdzenia |
| `ByItemEpicnessCountCalculationPart` | × liczba itemów danej rangi (Arena) | ✔ |
| warunek `{43b8e695}` | nieznany (Runic Compass) | ✘, nieistotne dla toola |

### Numery statów (`mStat`)

Pełna lista z poziomem pewności: `meta.json → statEnum`. Pewne: 0 = AP, 1 = armor, 2 = AD, 6 = MR, 12 = max HP (Titanborn 3%). Prawdopodobne: 4 = attack speed, 7 = MS, 8 = szansa na kryt, 9 = obrażenia kryta, 10 = AH, 14 = obecne HP, 29 = lethality, 31 = zasięg ataku.

`mStatFormula`: 0 = total, 1 = base, 2 = bonus.

✔ **Jednostka attack speeda we wzorach** (stat 4, bonus): **ułamek** bonusowego AS (0,40 = 40%), potwierdzone w grze (G1, Katarina R). Bonusowy AS obejmuje AS z levelu.

## 5. Zahaszowane nazwy

- **Pola i wartości w plikach .bin:** hasz `{xxxxxxxx}` = FNV-1a 32 z nazwy pisanej małymi literami (`scripts/lib/hashes.py → fnv1a32`). Normalizator odczytuje je na dwa sposoby:
  1. kandydatami z placeholderów `@Nazwa@` we wszystkich tooltipach (~24 tys. nazw),
  2. nazwami z tego samego obiektu (np. odwołanie `{69fe2b3a}` → `MaxRegenAmount` w Doran's Shield).
- **Klucze tablicy tekstów** (`lol.stringtable.json`, wersja 5): `xxh3_64(klucz małymi literami) & (2^38 − 1)` (`rst_hash`).
- Nieodczytane nazwy (~340, głównie wewnętrzne wartości bez tooltipu) są w `unresolved.json`.

## 6. Kontrola jakości

| Narzędzie | Co robi | Wynik |
|---|---|---|
| `npm test` (`engine/tests/`) | testy wzorów, arkusza statów, **kart efektów** (czy nazwy z kart są w danych), **silnika walki i procków** (kolejność, ICD, stacki) i **zgodności z grą** (`verification/cases/*.json`) | 341/341 ✔ (2026-12-10) |
| `npm run report` (`engine/tools/report.ts`) | przelicza wszystkie wzory itemów, run i skilli wybranych championów, składa tooltipy | `reports/pbe/` (quality.md, items/, runes.md, champions/) |

Stan 2026-12-09: **99,6% wzorów** przelicza się bez problemów, **99,4% wartości w tooltipach** jest odnalezionych. Reszta to stare zmienne skryptowe (`@f1@`, `@f2@`) i usunięte itemy (Goredrinker).

## 7. Silnik (`engine/`)

TypeScript uruchamiany bezpośrednio przez Node (bez kompilacji i bez zależności). Strona (`npm run app`, http://localhost:4173) używa tego samego kodu: serwer zamienia `.ts` na JS w locie.

| Plik | Rola |
|---|---|
| `src/stats.ts` | krzywa wzrostu, arkusz statów (base / bonus / total), AS |
| `src/formula.ts` | ewaluator wzorów; wynik = wartość + składniki (do breakdownu) |
| `src/tooltip.ts` | składanie tooltipów z szablonów |
| `src/effects.ts` | format kart efektów (`effects/`) i liczenie ich wyrażeń |
| `src/build.ts` | **arkusz statów buildu**: champion + level + itemy + runy + stan efektów → staty z breakdownem (fazy: `effects/README.md`) |
| `src/describe.ts` | opis tekstowy: wyniku (`80 + 40% AP`) i samego wzoru |
| `src/entities.ts` | łączenie danych itemów, run i skilli z ewaluatorem |
| `src/load-node.ts` | wczytywanie danych z dysku (Node) |
| `src/combat/damage.ts` | obrażenia jednego trafienia: odporności, penetracja, redukcje, kryt (`combat_formulas.md` §3) |
| `src/combat/sim.ts` | **silnik walki**: zdarzenia w czasie, cooldowny z haste, mana, atak (windup, pocisk), punkty wyzwalaczy dla procków, log z podziałem obrażeń na źródła i akcję timeline'u, która je spowodowała |
| `src/combat/queue.ts`, `status.ts` | kolejka zdarzeń (czas w µs, faza wygasania) oraz stacki z czasem trwania i wewnętrzne cooldowny (ICD) |
| `src/combat/procs.ts`, `scripts/` | **procki**: sekcje `procs` i `amps` kart efektów → reakcje na wyzwalacze (warunki, akcje, DoT-y, debuffy celu, wzmocnienia); nietypowe efekty jako skrypty (format: `effects/README.md`) |
| `src/combat/kits/*.ts` | kity championów: akcje timeline'u (na razie Xerath; bez kitu działają same ataki) |
| `src/combat/scenario.ts`, `report.ts` | scenariusz → wynik (obrażenia według źródeł, wartość marginalna itemów i run) → raport `.md` |
| `tools/report.ts` | raport jakości |
| `tools/serve.ts`, `web/` | strona na localhost (arkusz statów) |
| `tools/sim.ts` | `npm run sim`: uruchamia `scenarios/*.json`, zapisuje `reports/sim/` |
| `tests/*.test.ts` | testy |
