# Plan toola: kalkulator i optymalizator buildów (sezon 2027 / PBE)

> **Status:** etapy 0–3 oraz pierwsze wersje optymalizatora (5) i strony (6) są gotowe. Strona jest publiczna od 16.12.2026. Silnik ma 49 kitów championów, ruch, wiele celów i przeżywalność. Z etapu 4 (ekonomia) działa widok linii: fale, gold i poziomy samotnego lanera (21.12.2026). Szczegóły w pkt 7.
> **Ostatnia aktualizacja:** 2026-12-19, dane PBE 17.1.8488180. Jak używać strony: [README.md](README.md). Specyfikacja UI z 10.12: `docs/UI_PLAN.md`.

---

## 1. Wizja, czyli co ma umieć tool

1. **Dane:** zawiera wszystkie dane gry: staty championów, itemów i run, miniony i ich skalowanie w czasie, smoki, questy ról itd.
2. **Matematyka walki:** liczy obrażenia, odporności, penetrację, adaptive damage, attack speed, czasy animacji (windup i cast time), haste. Rozróżnia on-hit i on-attack. Obsługuje DoT-y (np. burn z Liandry) i liczniki walki (np. Riftmaker, Titanborn).
3. **Interakcje championów:** zna specyfikę każdego championa, np. „pętle” statów Ryze i Vladimira (AP ⇄ mana / HP).
4. **Smoki i buffy:** smoki, soule, Elder, Baron.
5. **Ekonomia w czasie:** wie, jaki level i ile golda ma postać w danym momencie gry. Uwzględnia minionów, pasywne złoto, questy ról, pasywkę Twisted Fate, soule Senny, Kleptomancy itd. Wpisujesz „Ahri lvl 12”, a tool sam wylicza czas gry i dostępny gold.
6. **Kalkulator buildu:** dodajesz itemy i runy, a tool pokazuje staty, obrażenia umiejętności, cooldowny i eHP. Do każdej liczby jest **breakdown**, czyli ile dokładnie daje każdy item, runa czy keystone.
7. **Optymalizator:** przeszukuje kombinacje z wybranej puli itemów i run. Można ustawić filtry, np. „co najmniej 300 bonusowej many” albo „co najmniej 2000 HP”. Ma trzy tryby:
   - **Tryb 1, prosty DPS w nieskończoność:** postać używa skilli od razu, gdy zejdą z cooldownu, według prostych priorytetów, i atakuje między nimi.
   - **Tryb 2, burst:** z góry zdefiniowana kombinacja dla każdego championa (wszystkie skille plus kilka auto ataków).
   - **Tryb 3, timeline użytkownika:** dokładna kolejność skilli i ataków, dowolnie długa, z przerwami. Przykład: odczekanie 0,5 s na wewnętrzny cooldown Lich Bane.
   - **Opcje stacków:** runy i itemy mogą być „pre-stacked” albo ładować się realistycznie w trakcie walki (Titanborn po 7 s, Blackfire Torch, burn z Liandry itd.).
   - **Cel:** dummy o dowolnych statach (nawet 0 odporności) albo champion z dowolnym buildem. Docelowo także gotowe, realistyczne presety przeciwników, np. oparte na popularności itemów.

---

## 2. Źródła i dane

**Liczby:** pliki gry PBE pobierane przez CommunityDragon. Klient składa z nich tooltipy, a nasze testy w Practice Tool potwierdzają, że się zgadzają. Format i konwencje: `docs/DATA_MODEL.md`.

**Logika efektów** (kiedy efekt działa, stacki, resety, co liczy się jako on-hit) nie jest w plikach. Źródła w tej kolejności:
1. tooltip (tagi i opis);
2. tagi spelli w danych (np. `Trait_AttackReset`);
3. wiki;
4. test w Practice Tool, ale tylko dla zasad ogólnych (zasada w `verification/PRACTICE_TOOL_TESTS.md`).

| Źródło | Rola |
|---|---|
| **CommunityDragon PBE** (bin + stringtable) | liczby i wzory: źródło główne |
| Wiki LoL | czasy i zachowania, których nie ma w danych; przy różnicy z PBE wygrywa PBE |
| Testy w Practice Tool | rozstrzyganie zasad ogólnych |
| Spideraxe / X | wczesne info o zmianach na PBE (potwierdzamy w plikach) |
| Riot API (match-v5 timeline) | kalibracja ekonomii po premierze (wymaga klucza) |
| Data Dragon | tylko arty (splash, loading) |

**Warstwy:** surowe dane → `scripts/normalize.py` → `data/normalized/pbe` → silnik (`engine/`). Ręcznie opisujemy tylko logikę: karty efektów w `effects/` (itemy, runy, pasywki), kity championów w `engine/src/combat/kits/` i opisy ze źródłami w `mechanics/`. Wszystkie liczby karta bierze z danych, więc po patchu zmieniamy ją tylko wtedy, gdy Riot zmieni **działanie** efektu.

### Stan matematyki

Zasady ogólne: `mechanics/combat_formulas.md` (✔ PBE = potwierdzone w grze).

| Obszar | Stan |
|---|---|
| Wzrost statów, wzory itemów i run (interpolacja, progi, ranged, mana), haste → CD | ✔ zweryfikowane |
| Attack speed (bonus jako ułamek, ratio, cap 3,003, mnożniki „total AS”) | ✔ PBE |
| Windup, anatomia ataku, anulowanie animacji, resety ataku | ✔ windup w grze; reszta z wiki, resety z tagów w danych |
| On-hit z obniżoną skutecznością | ✔ PBE |
| Odporności, penetracja, lethality, kryt, adaptive, sumowanie wzmocnień | opisane (wiki) |
| Cast time skilli, kanały, blokady | w silniku walki; czasy z danych (`mCastTime`, `mChannelDuration`), wyjątki opisane przy kitach |
| DoT-y: ticki i odświeżanie | w kartach efektów (sekcje `procs`), osobno dla każdego efektu |
| Pętle statów (Ryze, Vladimir, Archangel, RoA) | Ryze ma kartę i kit (pętla mana ⇄ AP zmierzona w grze, RY1); Vladimir czeka na swój kit |
| Smoki, soule, Elder, Baron | karty `effects/misc/`; liczby buffów z wiki, bo w plikach gry ich nie ma (A58–A60 w `verification/INTERACTIONS.md`) |
| Ruch, zasięg, Energized z marszu | `docs/MOVEMENT.md`; część potwierdzona na PBE (A63, M1, M2), cztery pytania otwarte |

---

## 3. Architektura

| Moduł | Co robi | Wejście → wyjście | Gdzie |
|---|---|---|---|
| **Pipeline danych** | pobiera i normalizuje dane, odczytuje hasze, ewaluuje wzory | CDragon → `[B]` JSON | `scripts/`, `engine/src/formula.ts` |
| **Karty efektów** | małe pliki: logika efektów itemów, run i skilli (liczby z danych) | opis → dane dla silnika | `effects/` (265 kart) |
| **Silnik statów** | champion + level + itemy + runy + buffy → pełny arkusz statów z breakdownem | deterministyczny, bez czasu | `engine/src/build.ts`, `stats.ts` |
| **Silnik walki** | symulacja zdarzeniowa (event queue): ataki, casty, cooldowny, buffy, DoT-y, ICD-y, liczniki, ruch | rotacja/timeline → log obrażeń | `engine/src/combat/` |
| **Kity championów** | Q/W/E/R, AA i pasywka każdej postaci w walce | akcja → zdarzenia silnika | `engine/src/combat/kits/` (49) |
| **Przeżywalność** | maksymalny przychodzący DPS, leczenie, tarcze | ta sama walka pod obrażeniami | `engine/src/combat/survival.ts` |
| **Model ekonomii** | czas gry ↔ level ↔ gold | rola, CS/min, profil KDA → krzywe | nie zaczęty |
| **Optymalizator** | przeszukiwanie buildów z filtrami | pula + cel + ograniczenia → ranking | `engine/web/optimizer*.js`, `search.js` |
| **UI** | kalkulator, timeline, wyniki | — | `engine/web/`, publikacja przez `npm run build:site` |

Zasada: **silnik działa niezależnie od UI**, tak jak przy projekcie Raid Puzzle, gdzie symulacja jest czystym kodem. Daje to testowalność i pozwala w przyszłości zmienić interfejs bez ruszania silnika. Strona, narzędzia Node (`npm run sim`, skrypty w `engine/tools/`) i testy korzystają z tego samego silnika.

---

## 4. Ekonomia: czas gry ↔ level ↔ gold

**Stan (2026-12-21):** działa pierwszy fragment, widok **Lane** (`engine/src/lane.ts`, `engine/web/lane.js`, opis w `mechanics/lane_view.md`): fale minionów do 30:00, gold i poziom championa, który sam dobija każdego miniona, zakupy przy falach, kolejność umiejętności i rotacja liczona na casterze, melee i cannonie. Reszta modelu poniżej nie jest zaczęta. Dane wejściowe są gotowe (`data/derived/sr_classic_pbe.json`, `mechanics/datamined_sr_constants.md`, `mechanics/economy_minions_gold_xp_turrets.md`). Na stronie level i itemy wpisuje się ręcznie, a optymalizator ogranicza budżet filtrem **Max gold**.

**Model teoretyczny** (możliwy od razu, z datamine'u):

- **XP:** krzywa CLASSIC z `mechanics/datamined_sr_constants.md`, XP z minionów z podziałem przy kilku championach w pobliżu, XP z championów (zabicia), bonusy z questów ról (top +13% XP na PBE).
- **Gold:**
  - pasywne złoto,
  - miniony (z ich skalowaniem w czasie),
  - plating wież,
  - kille, asysty i bounty,
  - kampy i pety w dżungli,
  - questy ról (bot: zmiana złota z minionów i cannona),
  - przypadki specjalne: TF, Senna, Kleptomancy, itemy z dochodem złota.
- **Parametry użytkownika:** rola, CS/min (np. 7), udział w killach, czas pierwszego powrotu do bazy (opcjonalnie).
- **„Ahri lvl 12”:** rozwiązujemy `XP(t) = próg lvl 12` → czas `t` → `gold(t)`. Do wyboru: moment osiągnięcia levelu albo środek przedziału.

**Kalibracja empiryczna** (po premierze 27.1, ~7.01.2027): Riot API match-v5 timeline podaje level, XP i gold co minutę dla każdego gracza. Średnie per rola i ranga pozwalają skalibrować model teoretyczny. Wymaga darmowego klucza deweloperskiego Riot, który zakładasz Ty. Na PBE takich danych nie ma.

**Budżet golda w buildzie:** na danym levelu zwykle nie ma się 6 itemów. Optymalizator powinien umieć „kupić” to, na co stać postać, łącznie z komponentami, np. 2 itemy + Lost Chapter + buty.

---

## 5. Optymalizacja

**Stan (2026-12-19):** pierwsza wersja działa na stronie (przycisk **Optimizer**, obsługa w [README](README.md#optymalizator)).

- **Zrobione:**
  - pula od użytkownika: wybrane sloty i itemy, opcje w wierszach run i shardów; pełne przeszukanie wszystkich kombinacji w Web Workers z możliwością zatrzymania;
  - odrzucanie konfliktów przed symulacją (duplikaty, grupy z limitem jednego egzemplarza, slot butów bota) z wyjaśnieniem w **Why incompatible?**;
  - sklep bierze tylko itemy z `shopSR: true`;
  - cele rankingu: DPS (Sustained), suma obrażeń w główny cel (Burst i Custom), leczenie i tarcze dla sojusznika, **Duel score**;
  - filtry po obliczeniach na najlepszych 100 000 wynikach: **Max gold**, zakresy statów z arkusza, wymagane i wykluczone itemy;
  - stacki początkowe itemów i run ustawiane dla całej puli (np. Yun Tal, runy Legend).
- **Duel score** (`runDuel` w `engine/src/combat/scenario.ts`): walka 1 na 1 powtarzana pod rosnącymi obrażeniami, w połowie fizycznymi i w połowie magicznymi. Wynik to maksymalny przychodzący DPS, przy którym build przeżywa własną rotację, pomnożony przez ułamek HP i tarczy celu, który zdążył zabrać. To jedna liczba łącząca obrażenia z przeżywalnością, zamiast planowanego frontu Pareto.
- **Zostaje:**
  - **beam search lub greedy** (dobieranie item po itemie i trzymanie N najlepszych) dla puli zbyt dużych na pełne przeszukanie (~100 legendarnych itemów, 5 slotów + buty, runy → miliardy kombinacji);
  - **front Pareto „obrażenia vs eHP”** jako alternatywa dla jednej liczby;
  - **kolejność itemów** (ścieżka buildu) i zakup komponentów w ramach budżetu (§4). Dziś porównania ścieżek powstają skryptami w `engine/tools/` dla konkretnych postaci.

---

## 6. Koszt i ryzyka

1. **Kity championów to największy koszt.** Liczby przychodzą z plików, ale logika (pasywki, resety, stacki, formy) jest ręczna. Zaczęliśmy od trzech postaci; dziś jest 49 kitów, dodawanych partiami według `docs/CHAMPION_KITS.md`. Pozostałe postacie mają w walce tylko AA i aktywki itemów. Każdy kit ma listę uproszczeń w `mechanics/champions/<Alias>.md` i w `notModeled`.
2. **Logika efektów niewidoczna w danych.** Uzupełniamy ją z tooltipów, tagów i wiki, a w grze testujemy tylko to, co rozstrzyga konkretną niewiadomą (pkt 8).
3. **Zmiany Riotu co patch.** PBE zmienia się prawie codziennie. Każde odświeżenie ma raport w `reports/pbe-<build>/` (różnice w kalkulatorze i w plikach gry), a `diff_live_vs_pbe.md` pokazuje zmiany sezonu. Po premierze 27.1 (~7.01.2027) źródłem prawdy stanie się live.
4. **Grafiki i znaki towarowe Riotu.** Narzędzie fanowskie jest dozwolone według polityki Riot „Legal Jibber Jabber”, pod warunkiem dodania noty i niepobierania opłat za dostęp. Strona jest publiczna, nota jest w README.
5. **Draft desk czyta lokalnego klienta (LCU).** To API nie jest wspierane przez Riot i może się zmienić. Narzędzie jest lokalne i nie trafia do repo.

---

## 7. Etapy

| # | Etap | Kryterium „gotowe” | Stan |
|---|---|---|---|
| 0 | **Planowanie, dane, pytania** | ten plik plus decyzje z pkt 9 | ✔ |
| 1 | **Normalizacja + ewaluator wzorów + generator tooltipów + weryfikacja** | ≥95% tooltipów itemów i run zgodnych z grą | ✔ zasady ogólne potwierdzone w grze (testy w `verification/`). Bieżący raport z 49 championami (`reports/pbe/quality.md`): 99,4% wzorów liczy się bez problemów, 92,7% pól w tooltipach ma wartość |
| 2 | **Silnik statów** + Katarina, Xerath, Jinx | arkusz statów z breakdownem; zasady ogólne arkusza (kolejność faz, adaptive, tenacity, MS) zgodne z HUD-em | ✔ testy S1–S4 w grze zgodne (2026-12-09) |
| 3 | **Silnik walki**: tryb 3 (timeline), potem 2 (burst), potem 1 (rotacja) | obrażenia z kombinacji zgodne z testem na dummy w grze (±1%) | ✔ tryby 1–3, ruch, wiele celów, przeżywalność, 49 kitów. Zgodność z grą pilnują pomiary w `verification/cases/` (16 przypadków arkusza i 13 plików pomiarów walki), odtwarzane przez `npm test` |
| 4 | **Ekonomia** | krzywe level/gold; potem kalibracja z Riot API | 🟡 widok Lane: fale, gold i XP z minionów dla samotnego lanera, zakupy, miniony jako cel rotacji. Zostają: dzielenie XP, zabicia, dżungla, cele mapy, kalibracja (§4) |
| 5 | **Optymalizator** | ranking buildów z filtrami w czasie rzędu sekund | ✔ pierwsza wersja na stronie (§5); zostaje beam search, Pareto i ścieżka buildu |
| 6 | **UI** (localhost w przeglądarce) | może powstawać równolegle od etapu 2 | ✔ pełna strona: kolumny A/B, setup, staty, wartości efektów, tryby 1–3 z osią czasu, porównanie A vs B, przeżywalność, optymalizator. Lokalnie `npm run app`, publicznie GitHub Pages |
| 7 | **Rozszerzanie** o kolejnych championów, smoki, presety przeciwników; później strona publiczna | — | 🟡 49 championów, smoki i buffy (karty Misc), strona publiczna od 16.12.2026. Zostają: reszta championów, cel-champion z buildem, presety przeciwników, miniony i wieże |

Poza pierwotnym planem powstały:
- **Poradniki buildów** w `builds/` (lokalne, poza gitem): zakupy, runy i porównania dla konkretnych postaci, liczone skryptami z `engine/tools/`. Indeks: `builds/README.md`.
- **Draft desk** (`engine/draft/`, `npm run draft`; lokalny, poza gitem): osobna strona do champion selecta. Czyta potwierdzone picki i bany z lokalnego klienta i rankinguje pulę na mid i support według zamrożonych statystyk matchupów. Opis i źródła danych: `engine/draft/README.md`.

### 7.1 Etap 2: co powstało

1. **Arkusz statów** (`engine/src/build.ts`): każdy stat jest sumą wkładów ze źródłem (champion, level, item, runa, shard, efekt), więc breakdown wynika wprost z obliczeń. Fazy liczenia i wartości pochodne (MS, regeneracja, tenacity) opisuje `effects/README.md`.
2. **Karty efektów** (`effects/`): dziś 265 kart, w tym 147 itemów, 68 run i shardów, 39 championów, 7 Misc i 4 summonery. Format opisuje `effects/README.md`.
3. **Strona** (`npm run app`, http://localhost:4173): dwa setupy A i B, staty, wartości efektów, umiejętności, sekcja obrażeń z trybami sustained, burst i custom input. Symulacja walki liczy się w przeglądarce tym samym silnikiem. Stan jest w `localStorage`, „Copy link” zapisuje go w linku.
4. **Testy:** karty sprawdzane względem danych po każdym patchu; testy zgodności z grą liczone przez arkusz. Cały zestaw to 42 pliki w `engine/tests/` (1358 testów, 21.12.2026).
5. **Zasady potwierdzone w grze (S1–S4):** wzmocnienia (Rabadon) liczą się po konwersjach; adaptive przy remisie bierze typ championa; tenacity z itemów, shardu i eliksiru mnoży się; Celerity wzmacnia też płaskie MS z butów; soft cap MS powyżej 415 działa jak w danych.

### 7.2 Etap 3: plan, decyzje i stan

**Decyzje z 2026-12-09 i co się zmieniło:**
- **Czas** jest ciągły; wyniki pokazujemy z dokładnością do 0,001 s.
- **Odległość i ruch:** pierwotnie odległość była tylko parametrem scenariusza. Od 12.12 silnik symuluje podejście na zasięg i kiting między atakami względem nieruchomej grupy celów (`docs/MOVEMENT.md`). Geometrii 2D, kolizji i ruchu przeciwnika nadal nie ma.
- **Kolejność championów:** Xerath, potem Jinx, na końcu Katarina. Kolejne 46 kitów doszło później partiami.
- **Zakres efektów:** od razu wszystkie itemy, runy i keystone'y. W grze testujemy tylko to, czego nie rozstrzygają dane i wiki. Keystone'y z prostym wzorem (np. Electrocute) opieramy na danych i wiki.
- **Cel:** zaczęliśmy od jednego. Dziś umiejętności obszarowe mają **Targets hit**, a wynik pokazuje osobno główny cel i sumę dla wszystkich celów.
- **Scenariusze bez UI** nadal działają: pliki JSON w `scenarios/`, uruchamiane przez `npm run sim`. Raport trafia do `.md` i `.json` z pełnym logiem.

**Kroki:**
1. Obrażenia jednego trafienia: kryt, wzmocnienia, penetracja, odporności, redukcje (`combat_formulas.md` §3).
2. Silnik zdarzeń (tryb 3): windup i cast, lot pocisków, CD z haste, mana, buffy, stacki, ICD, ticki DoT-ów.
3. Wyzwalacze w kartach efektów (on-hit, on-attack, trafienie skillem, cast, co X s) dla wszystkich itemów i run.
4. Kity: Xerath, Jinx, Katarina (moduły w kodzie, liczby z danych).
5. Tryb 2 (burst: gotowe kombo) i tryb 1 (rotacja z priorytetami, DPS w czasie T).
6. Raport z podziałem obrażeń na źródła:
   - **bezpośrednio:** ile zadał sam proc;
   - **marginalnie:** o ile spada wynik bez danego itemu lub runy.
7. Testy zasad ogólnych na manekinie w Practice Tool. Kryterium: kombo zgodne z grą z dokładnością ±1%.

**Stan na 2026-12-19:**
- **Kity:** 49 postaci w `engine/src/combat/kits/`, każda z presetem burst w `presets/burst/` i opisem w `mechanics/champions/`. Domyślne rotacje są w tabeli w [README](README.md#domyślne-rotacje). Mechaniki wspólne (pociski, recasty, ładunki) są w `abilities.ts` i `charges.ts`.
- **Ruch i zasięg** (`movement.ts`): tryby approach, kite, stand i legacy; Energized ładuje się z marszu i z Flasha; zasięg AA sprawdzany przy starcie ataku.
- **Wiele celów:** liczba trafionych celów na krok, Runaan, pobliski manekin dla efektów wymagających drugiego przeciwnika.
- **Przeżywalność** (`survival.ts`): maksymalny przychodzący DPS z leczeniem, tarczami i redukcjami, osobno dla każdego typu obrażeń.
- **Granice pomiaru:** Combat Start oddziela przygotowanie od liczonej walki; wynik uwzględnia obrażenia ponad pozostałe HP.
- **Audyty:** `docs/CORE_AUDIT.md` (10.12, tagi obrażeń i wyzwalacze) oraz `docs/AUDIT_2026-12-12.md`, po którym powstał model ruchu.

**Historia kroków (stan z 2026-12-10):**
- **Gotowe:** obrażenia jednego trafienia (`engine/src/combat/damage.ts`) i silnik zdarzeń (`sim.ts`: cooldowny z haste, mana, atak z windupem i pociskiem, wzmocnienia).
- **Gotowe:** scenariusze i raport z wartością marginalną (`npm run sim`) oraz kit Xeratha.
- **Gotowe:** system procków (`engine/src/combat/procs.ts`): karty mają sekcje `procs` i `amps` (format w `effects/README.md`). Wzorowane na symulatorze GW2: kolejka zdarzeń z fazami, wspólne ICD (np. jeden Spellblade dla wszystkich itemów), stacki ze wspólnym lub osobnym timerem, liczniki „co N trafień w oknie”, każde obrażenie pamięta akcję timeline'u, która je spowodowała.
- **Karty z prockami (84, stan 2026-12-10):** wszystkie itemy i runy, których efekt zmienia obrażenia przeciw jednemu celowi: procki on-hit, Spellblade, Energized, DoT-y, debuffy celu, wzmocnienia, aktywki itemów (`{"do": "active", "item": 3146}`), egzekucja Collectora, przywracanie many (Presence of Mind).
- **Pominięte celowo:** to, czego nadal nie modelujemy, jest w §7.3 (lista na później) i w polach `notModeled` kart.
- **Gotowe:** kit Jinx (`engine/src/combat/kits/Jinx.ts`, 2026-12-10): minigun z Rev'd up, rakiety (kara AS, mana, splash), W, E, R, Get Excited! po zabójstwie (trigger `takedown`). Scenariusze `jinx_on_hit` i `jinx_rockets_combo`.
- **Gotowe:** kit Katariny (`kits/Katarina.ts`, 2026-12-10): sztylety Q i W, podniesienie (akcja `pickup` albo E), Shunpo z resetem ataku, kanał R z przerwaniem (`knives`), Voracity. Scenariusz `katarina_combo`.
- **Gotowe (2026-12-10), braki silnika z `docs/UI_PLAN.md` pkt 5:** koniec walki przy śmierci celu, start ze stackami, karty Misc (buffy, smoki, Elder, Baron, eliksiry), questy ról, summonery z danych gry (Ignite i Exhaust w walce), Unsealed Spellbook, minuta gry (Gathering Storm, Conditioning), tryby 1 (sustained) i 2 (burst, `presets/burst/`). Szczegóły w `docs/UI_PLAN.md` pkt 5.
- **Gotowe (2026-12-10), strona:** pełna pierwsza wersja według `docs/UI_PLAN.md` (pkt 5 tam: co zrobione i co uproszczone).
- **Założenia do sprawdzenia:** `verification/ASSUMPTIONS.md` (każde ma ID, np. A3, i to samo ID stoi w kodzie lub karcie). Na 13.12 lista pytań o itemy i runy jest pusta; kolejne ID zaczynają się od A85.
- **Zasady pracy:** scenariusze i testy piszę ja. Ty mówisz, co sprawdzić albo policzyć w silniku.

### 7.3 Na później (stan 2026-12-19)

Jedna lista rzeczy odłożonych. Otwarte pytania do sprawdzenia w grze są osobno: `verification/ASSUMPTIONS.md` (itemy i runy), `verification/CHAMPION_TESTS.md` (championowie) i `docs/MOVEMENT.md` (ruch).

**Cel i przeciwnicy:**
- cel-champion z własnym buildem (dziś manekin z wpisanymi HP, pancerzem, MR i tarczą);
- gotowe, realistyczne presety przeciwników;
- kity pozostałych championów.

**Ekonomia, miniony i wieże (tryb 4):**
- Widok Lane liczy gold i XP z fal dla samotnego lanera. Zostają: dzielenie XP, niepełny CS, zabicia i asysty, dżungla, wieże, obrażenia obszarowe rozłożone na całą falę, obrażenia od minionów.
- Do sprawdzenia w grze: odstęp fal po 14:00 (wiki 25 s, konfiguracja 30 s), pancerz melee od 6. ulepszenia, rekord melee strony Order (440 HP zamiast 430), czas dojścia fali na środek linii.
- Runy i itemy ekonomiczne: Cash Back, Kleptomancy (nagrody), Treasure Hunter, Elixir of Avarice (Triple Tonic), Biscuit Delivery (leczenie), Time Warp Tonic (mikstury), trinkety z Grisly Mementos.
- **Gold generation** z itemów supportowych liczy się do Jack of All Trades (📖 wiki). W danych nie jest statem, tylko pasywką itemu: przy modelu ekonomii dopisać te itemy w `jackStatTypes` (`engine/src/build.ts`, tak jak AD Sterak's).

**Prędkość ruchu i ruch w walce** (silnik liczy MS w czasie, a Energized ładuje się z marszu; Fleet Footwork ma już MS w karcie):
- Stormraider's Surge ma MS i odporność na spowolnienia tylko w `notModeled`; karta Stormsurge nie liczy MS (zanikający MS: stacks `decay`, jak Stridebreaker);
- Cloud drake: MS poza walką przez zmienną `inCombat` (jak Relentless Hunter);
- Dead Man's Plate nie buduje Momentum od nowa w trakcie ruchu;
- Mercurial Scimitar: ghosting i zdejmowanie CC (silnik nie ma CC na championie);
- ograniczenia modelu ruchu z `docs/MOVEMENT.md`: ruch podczas ładowania Q Xeratha, poruszający się przeciwnik, kolizje, geometria 2D; Rocketbelt i E Katariny nie ładują Energized.

**Sojusznicy:** Approach Velocity od CC sojusznika (7,5%), strefy Glacial Augment, Crimson Lucidity za pomoc sojusznikom; dziś jest tylko manekin sojusznika na heale i tarcze.

**Silnik walki:**
- kilku przeciwników po kolei: Press the Attack i inne efekty „do końca walki” stackują się od nowa na każdym;
- negacja warunków w kartach (np. Rev'd up tylko przy minigunie);
- Death's Dance w samej walce: Ignore Pain rozkłada obrażenia w czasie (dziś tylko wiersz w survivability), Defy po zabójstwie przy kilku celach albo z oknem „co po walce”;
- wydajność, gdyby strona znów zwalniała: `env` w `procs.ts` buduje zmienne dla każdego procka przy każdym zdarzeniu (najwięcej czasu w profilu); strona liczy już walki po kawałku i przerywa nieaktualne liczenie.

**Optymalizator:** beam search dla dużych pul, front Pareto, kolejność itemów i zakup komponentów w budżecie (§5).

**Przy dodawaniu kitu championa** (aktualny przewodnik krok po kroku: `docs/CHAMPION_KITS.md`). Silnik robi resztę sam, jeśli kit poda to:
- klasyfikację każdego trafienia z wiki (typ obrażeń, tagi: `AOE` daje 8% z Axiom Arcanist zamiast 12%, `Periodic`, `BasicAttack`, on-hit);
- CC z czasem trwania (`applyCC`): Approach Velocity, Glacial Augment, Cheap Shot, Font of Life, Imperial Mandate, Aftershock;
- dashe, blinki, teleporty i wyjście ze stealth przez `sim.moved()`: Sudden Impact (stealth silnik jeszcze nie zna). **Sprawdzić u każdego championa, które umiejętności to dashe** (lunge się nie liczą);
- heale i tarcze ze źródłem `champion:<Alias>:<slot>`: wtedy działa heal and shield power i Axiom na ulcie (heale tylko na sojuszników, tarcze wszystkie; premia dodawana do HSP, A73). Wyjątki z wiki: life steal z ulta jest wzmacniany, regen z R Mundo też, tarcza z R Kleda tylko pierwsza;
- pety z ulta (tag `Pet`): Axiom je wzmacnia; efekty „obok ulta” już nie (Illaoi, Ryze);
- resety po takedownie (jak Voracity);
- on-hity championa (Ekko P, Kai'Sa P, Braum P) jako procy `on: hit` w karcie championa, nie w kodzie kitu: wtedy Dusk and Dawn i Guinsoo's same je powtarzają (test w `procs.test.ts`); jednorazowe z `{"repeat": false}`, według listy kategorii z wiki Guinsoo's Rageblade; pety i Shojin (stacki od obrażeń peta, poza wrodzonymi);
- skalowanie z MS (np. Hecarim): Relentless Hunter i inne bonusy poza walką się nie liczą;
- champion bez many: Presence of Mind daje energię, Manaflow Band zamienia się na Axiom (📖 wiki); Elise, Jayce, Nidalee i Zoe mają Nimbus Cloak zamiast Axiom, a Zoe rzuca summonery przez Spell Thief;
- które akcje są natychmiastowe albo przerywalne (`Kit.ui`): ustalamy przy przeglądzie każdego kitu.

---

## 8. Testy do zrobienia w grze (PBE, Practice Tool)

Zasada (co testujemy, czemu ufamy), wyniki i lista otwartych testów: **`verification/PRACTICE_TOOL_TESTS.md`**. Wyniki zapisujemy jako przypadki w `verification/cases/` (opis w `verification/README.md`), więc `npm test` pilnuje ich po każdym patchu. Pomiary i pytania dla championów są w `verification/CHAMPION_TESTS.md`, wyniki interakcji itemów i run w `verification/INTERACTIONS.md`.

---

## 9. Decyzje

| Temat | Decyzja (2026-12-09, z późniejszymi zmianami) |
|---|---|
| Platforma | aplikacja w przeglądarce. Lokalnie `npm run app`; od 16.12.2026 także publicznie na GitHub Pages (https://kaperagamedesign.github.io/LoL_Simulator/), budowana przez `npm run build:site` przy każdym pushu na `main` |
| Pierwsi championowie | **Katarina, Xerath, Jinx**; kolejne partie według potrzeb (dziś 49) |
| Ekonomia | model teoretyczny; kalibracja z Riot API, gdy będzie klucz deweloperski (ogarnia użytkownik) |
| Odbiorcy | strona jest publiczna; poradniki w `builds/`, materiały źródłowe i większość raportów zostają lokalnie (`.gitignore`) |
| Priorytet | najpierw dobre, zweryfikowane dane i biblioteka mechanik, łatwa w utrzymaniu i rozbudowie, zwłaszcza o mechaniki championów |
| Testy w grze | logikę, trudniejsze przypadki i edge case'y użytkownik sprawdza w Practice Tool na PBE |
| Język toola | angielski (kod, karty, strona, raporty) |
| UI a dane | UI na razie proste, przebudowa na końcu. Silnik zapisuje wyniki z podziałem na źródła (item, runa, keystone, shard, proc), żeby później dało się pokazać np. ile obrażeń w rotacji daje dany keystone albo proc itemu |
