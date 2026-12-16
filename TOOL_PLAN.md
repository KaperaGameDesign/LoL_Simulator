# Plan toola: kalkulator i optymalizator buildów (sezon 2027 / PBE)

> **Status:** etapy 1 i 2 zakończone. Etap 3 (silnik walki): tryby 1–3, kity Xeratha, Jinx i Katariny gotowe; czeka test kombo w grze. Szczegóły w pkt 7.
> **Ostatnia aktualizacja:** 2026-12-10. Plan UI i trybów: `docs/UI_PLAN.md`.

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

**Warstwy:** surowe dane → `scripts/normalize.py` → `data/normalized/pbe` → silnik (`engine/`). Ręcznie opisujemy tylko logikę efektów: `mechanics/` dziś, karty efektów w silniku od etapu 2. Wszystkie liczby karta bierze z danych, więc po patchu zmieniamy ją tylko wtedy, gdy Riot zmieni **działanie** efektu.

### Stan matematyki

Zasady ogólne: `mechanics/combat_formulas.md` (✔ PBE = potwierdzone w grze).

| Obszar | Stan |
|---|---|
| Wzrost statów, wzory itemów i run (interpolacja, progi, ranged, mana), haste → CD | ✔ zweryfikowane |
| Attack speed (bonus jako ułamek, ratio, cap 3,003, mnożniki „total AS”) | ✔ PBE |
| Windup, anatomia ataku, anulowanie animacji, resety ataku | ✔ windup w grze; reszta z wiki, resety z tagów w danych |
| On-hit z obniżoną skutecznością | ✔ PBE |
| Odporności, penetracja, lethality, kryt, adaptive, sumowanie wzmocnień | opisane (wiki) |
| Cast time skilli, kanały, blokady | dane są (`mCastTime`, `mChannelDuration`); logika w silniku walki (etap 3) |
| DoT-y: ticki i odświeżanie | ❓ per efekt, przy kartach efektów |
| Pętle statów (Ryze, Vladimir, Archangel, RoA) | ❓ przy dodawaniu tych championów |
| Smoki, soule, Elder, Baron | ❓ datamine + wiki (etap 7) |

---

## 3. Architektura

| Moduł | Co robi | Wejście → wyjście |
|---|---|---|
| **Pipeline danych** | pobiera i normalizuje dane, odczytuje hasze, ewaluuje wzory | CDragon → `[B]` JSON |
| **Karty efektów** | małe pliki: logika efektów itemów, run i skilli (liczby z danych) | opis → dane dla silnika |
| **Silnik statów** | champion + level + itemy + runy + buffy → pełny arkusz statów z breakdownem | deterministyczny, bez czasu |
| **Silnik walki** | symulacja zdarzeniowa (event queue): ataki, casty, cooldowny, buffy, DoT-y, ICD-y, liczniki | rotacja/timeline → log obrażeń |
| **Model ekonomii** | czas gry ↔ level ↔ gold | rola, CS/min, profil KDA → krzywe |
| **Optymalizator** | przeszukiwanie buildów z filtrami | pula + cel + ograniczenia → ranking |
| **UI** | kalkulator, timeline, wyniki | — |

Zasada: **silnik działa niezależnie od UI**, tak jak przy projekcie Raid Puzzle, gdzie symulacja jest czystym kodem. Daje to testowalność i pozwala w przyszłości zmienić interfejs bez ruszania silnika.

---

## 4. Ekonomia: czas gry ↔ level ↔ gold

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

- **Przestrzeń:** pełne przeszukanie jest nierealne (~100 legendarnych itemów, 5 slotów + buty, runy → miliardy kombinacji). Rozwiązania:
  - **pula od użytkownika** (np. 15 itemów → C(15,5) = 3003 × buty × keystone'y, co da się sprawdzić w pełni),
  - **beam search lub greedy** (dobieranie item po itemie i trzymanie N najlepszych),
  - **odcinanie** kombinacji, które nie spełniają filtrów, zanim zostaną zasymulowane.
- **Cel:** DPS (tryb 1), obrażenia burstu albo czas do zabicia (tryby 2 i 3). Opcjonalnie **front Pareto „obrażenia vs eHP”** zamiast jednej liczby.
- **Kolejność itemów** (ścieżka buildu) to osobne zadanie na później. Najpierw optymalizujemy końcowy zestaw przy danym budżecie.
- **Wydajność:** silnik statów jest tani. Symulacja timeline'u to milisekundy, więc tysiące buildów zajmą sekundy. Dodatkowo przeszukiwanie można zrównoleglić.

---

## 6. Koszt i ryzyka

1. **Kity championów to największy koszt.** Liczby przyjdą z plików, ale logika (pasywki, resety, stacki, formy) jest ręczna. Proste kity magów to godziny pracy, ale skomplikowane (Aphelios, Viego, Kindred, Nidalee) to dni. Rozwiązanie: **zacząć od 3–5 championów** i rozszerzać listę według potrzeb.
2. **Logika efektów niewidoczna w danych.** Uzupełniamy ją z tooltipów, tagów i wiki, a w grze testujemy tylko zasady ogólne (pkt 8).
3. **Zmiany Riotu co patch.** Dane odświeżają się same, a diff (`diff_live_vs_pbe.md`) pokaże, które karty zachowań mogą wymagać przeglądu.
4. **Grafiki i znaki towarowe Riotu.** Narzędzie fanowskie jest dozwolone według polityki Riot „Legal Jibber Jabber”, pod warunkiem dodania noty i niepobierania opłat za dostęp. Ma to znaczenie, jeśli tool będzie publiczny.

---

## 7. Etapy

| # | Etap | Kryterium „gotowe” | Stan |
|---|---|---|---|
| 0 | **Planowanie, dane, pytania** | ten plik plus decyzje z pkt 9 | ✔ |
| 1 | **Normalizacja + ewaluator wzorów + generator tooltipów + weryfikacja** | ≥95% tooltipów itemów i run zgodnych z grą | ✔ 99,6% wzorów, 99,4% wartości w tooltipach; zasady ogólne potwierdzone w grze (testy w `verification/`) |
| 2 | **Silnik statów** + Katarina, Xerath, Jinx | arkusz statów z breakdownem; zasady ogólne arkusza (kolejność faz, adaptive, tenacity, MS) zgodne z HUD-em | ✔ testy S1–S4 w grze zgodne (2026-12-09) |
| 3 | **Silnik walki**: tryb 3 (timeline), potem 2 (burst), potem 1 (rotacja) | obrażenia z kombinacji zgodne z testem na dummy w grze (±1%) | 🟡 kroki 1–6 gotowe (tryby 1–2: 2026-12-10); czeka test kombo w grze (krok 7) |
| 4 | **Ekonomia** | krzywe level/gold; potem kalibracja z Riot API | — |
| 5 | **Optymalizator** | ranking buildów z filtrami w czasie rzędu sekund | — |
| 6 | **UI** (localhost w przeglądarce) | może powstawać równolegle od etapu 2 | 🟡 pierwsza wersja pełnej strony (`npm run app`): kolumny A/B, setup, staty, wartości efektów, tryby 1–3 z osią czasu i porównaniem; czeka na przegląd. Specyfikacja i stan: `docs/UI_PLAN.md` |
| 7 | **Rozszerzanie** o kolejnych championów, smoki, presety przeciwników; później strona publiczna | — | — |

### 7.1 Etap 2: co powstało

1. **Arkusz statów** (`engine/src/build.ts`): każdy stat jest sumą wkładów ze źródłem (champion, level, item, runa, shard, efekt), więc breakdown wynika wprost z obliczeń. Fazy liczenia i wartości pochodne (MS, regeneracja, tenacity) opisuje `effects/README.md`.
2. **Karty efektów** (`effects/`, 56 kart): shardy, runy ze statami, itemy z pasywkami dającymi staty, pasywka i Q Jinx. Stan efektów (stacki, przełączniki) ustawia się ręcznie. Wyzwalacze w czasie dojdą w etapie 3.
3. **Strona** (`npm run app`, http://localhost:4173): dwa setupy A i B, staty, wartości efektów, umiejętności, sekcja obrażeń z trybami sustained, burst i custom input. Symulacja walki liczy się w przeglądarce tym samym silnikiem. Stan jest w `localStorage`, „Copy link” zapisuje go w linku.
4. **Testy:** karty sprawdzane względem danych po każdym patchu; testy zgodności z grą liczone przez arkusz.
5. **Zasady potwierdzone w grze (S1–S4):** wzmocnienia (Rabadon) liczą się po konwersjach; adaptive przy remisie bierze typ championa; tenacity z itemów, shardu i eliksiru mnoży się; Celerity wzmacnia też płaskie MS z butów; soft cap MS powyżej 415 działa jak w danych.

### 7.2 Etap 3: plan i decyzje (2026-12-09)

**Decyzje:**
- **Czas** jest ciągły; wyniki pokazujemy z dokładnością do 0,001 s.
- **Odległość** jest parametrem scenariusza, np. dla lotu pocisku. Ruchu po mapie nie symulujemy.
- **Kolejność championów:** Xerath, potem Jinx, na końcu Katarina.
- **Zakres efektów:** od razu wszystkie itemy, runy i keystone'y. W grze testujemy tylko zasady ogólne. Keystone'y z prostym wzorem (np. Electrocute) opieramy na danych i wiki.
- **Cel:** na start jeden; trafienia w kilka celów dojdą później.
- **Bez UI:** scenariusze to pliki JSON w `scenarios/`, uruchamiane przez `npm run sim`. Raport trafia do `.md` i `.json` z pełnym logiem.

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

**Stan:**
- **Gotowe:** obrażenia jednego trafienia (`engine/src/combat/damage.ts`) i silnik zdarzeń (`sim.ts`: cooldowny z haste, mana, atak z windupem i pociskiem, wzmocnienia).
- **Gotowe:** scenariusze i raport z wartością marginalną (`npm run sim`) oraz kit Xeratha.
- **Gotowe:** system procków (`engine/src/combat/procs.ts`): karty mają sekcje `procs` i `amps` (format w `effects/README.md`). Wzorowane na symulatorze GW2: kolejka zdarzeń z fazami, wspólne ICD (np. jeden Spellblade dla wszystkich itemów), stacki ze wspólnym lub osobnym timerem, liczniki „co N trafień w oknie”, każde obrażenie pamięta akcję timeline'u, która je spowodowała.
- **Karty z prockami (84, stan 2026-12-10):** wszystkie itemy i runy, których efekt zmienia obrażenia przeciw jednemu celowi: procki on-hit, Spellblade, Energized, DoT-y, debuffy celu, wzmocnienia, aktywki itemów (`{"do": "active", "item": 3146}`), egzekucja Collectora, przywracanie many (Presence of Mind).
- **Pominięte celowo:** to, czego nadal nie modelujemy, jest w §7.3 (lista na później) i w polach `notModeled` kart.
- **Gotowe:** kit Jinx (`engine/src/combat/kits/Jinx.ts`, 2026-12-10): minigun z Rev'd up, rakiety (kara AS, mana, splash), W, E, R, Get Excited! po zabójstwie (trigger `takedown`). Scenariusze `jinx_on_hit` i `jinx_rockets_combo`.
- **Gotowe:** kit Katariny (`kits/Katarina.ts`, 2026-12-10): sztylety Q i W, podniesienie (akcja `pickup` albo E), Shunpo z resetem ataku, kanał R z przerwaniem (`knives`), Voracity. Scenariusz `katarina_combo`.
- **Gotowe (2026-12-10), braki silnika z `docs/UI_PLAN.md` pkt 5:** koniec walki przy śmierci celu, start ze stackami, karty Misc (buffy, smoki, Elder, Baron, eliksiry), questy ról, summonery z danych gry (Ignite i Exhaust w walce), Unsealed Spellbook, minuta gry (Gathering Storm, Conditioning), tryby 1 (sustained) i 2 (burst, `presets/burst/`). Szczegóły w `docs/UI_PLAN.md` pkt 5.
- **Gotowe (2026-12-10), strona:** pełna pierwsza wersja według `docs/UI_PLAN.md` (pkt 5 tam: co zrobione i co uproszczone).
- **Następne:** Twój przegląd strony i poprawki; potem cel-champion, miniony (tryb 4) i kity kolejnych championów.
- **Założenia do sprawdzenia:** `verification/ASSUMPTIONS.md` (każde ma ID, np. A3, i to samo ID stoi w kodzie lub karcie).
- **Zasady pracy:** scenariusze i testy piszę ja. Ty mówisz, co sprawdzić albo policzyć w silniku.

### 7.3 Na później (stan 2026-12-11)

Jedna lista rzeczy odłożonych. Otwarte założenia do sprawdzenia w grze są osobno: `verification/ASSUMPTIONS.md`.

**Ekonomia, miniony i wieże (tryb 4):**
- XP i gold w czasie (§4), farma minionów, wieże.
- Runy i itemy ekonomiczne: Cash Back, Kleptomancy (nagrody), Treasure Hunter, Elixir of Avarice (Triple Tonic), Biscuit Delivery (leczenie), Time Warp Tonic (mikstury), trinkety z Grisly Mementos.
- **Gold generation** z itemów supportowych liczy się do Jack of All Trades (📖 wiki). W danych nie jest statem, tylko pasywką itemu: przy modelu ekonomii dopisać te itemy w `jackStatTypes` (`engine/src/build.ts`, tak jak AD Sterak's).

**Prędkość ruchu w walce** (silnik liczy już MS w czasie: Nimbus Cloak, Approach Velocity, Crimson Lucidity):
- karty, które mają MS jeszcze tylko w `notModeled`: Fleet Footwork, Stormsurge, Stormraider's Surge (zanikający MS: stacks `decay`, jak Stridebreaker);
- Cloud drake: MS poza walką przez zmienną `inCombat` (jak Relentless Hunter);
- ruch postaci: Energized ładuje się też z ruchu (1 stack na 24 jednostki), Dead Man's Plate buduje się od nowa;
- Mercurial Scimitar: ghosting i zdejmowanie CC (silnik nie ma CC na championie).

**Sojusznicy:** Approach Velocity od CC sojusznika (7,5%), strefy Glacial Augment, Crimson Lucidity za pomoc sojusznikom; dziś jest tylko manekin sojusznika na heale i tarcze.

**Silnik walki:**
- opcja scenariusza „start bez naładowania” (Dead Man's Plate i Energized startują dziś naładowane, Heartsteel nie);
- kilku przeciwników po kolei: Press the Attack i inne efekty „do końca walki” stackują się od nowa na każdym;
- negacja warunków w kartach (np. Rev'd up tylko przy minigunie);
- Death's Dance w samej walce: Ignore Pain rozkłada obrażenia w czasie (dziś tylko wiersz w survivability), Defy po zabójstwie przy kilku celach albo z oknem „co po walce”;
- wydajność, gdyby strona znów zwalniała: `env` w `procs.ts` buduje zmienne dla każdego procka przy każdym zdarzeniu (najwięcej czasu w profilu); strona liczy już walki po kawałku i przerywa nieaktualne liczenie.

**Optymalizator:** brać tylko itemy z `shopSR: true` (np. Rite of Ruin jest tylko w innych trybach); kolejność itemów (§5).

**Przy dodawaniu kitu championa** (kity dziś: Xerath, Jinx, Katarina). Silnik robi resztę sam, jeśli kit poda to:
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

Zasada (co testujemy, czemu ufamy), wyniki i lista otwartych testów: **`verification/PRACTICE_TOOL_TESTS.md`**. Wyniki zapisujemy jako przypadki w `verification/cases/` (opis w `verification/README.md`), więc `npm test` pilnuje ich po każdym patchu.

---

## 9. Decyzje

| Temat | Decyzja (2026-12-09) |
|---|---|
| Platforma | aplikacja w przeglądarce na localhost; później może strona publiczna (GitHub Pages albo domena) |
| Pierwsi championowie | **Katarina, Xerath, Jinx** |
| Ekonomia | model teoretyczny; kalibracja z Riot API, gdy będzie klucz deweloperski (ogarnia użytkownik) |
| Odbiorcy | na razie tylko użytkownik |
| Priorytet | najpierw dobre, zweryfikowane dane i biblioteka mechanik, łatwa w utrzymaniu i rozbudowie, zwłaszcza o mechaniki championów |
| Testy w grze | logikę, trudniejsze przypadki i edge case'y użytkownik sprawdza w Practice Tool na PBE |
| Język toola | angielski (kod, karty, strona, raporty) |
| UI a dane | UI na razie proste, przebudowa na końcu. Silnik zapisuje wyniki z podziałem na źródła (item, runa, keystone, shard, proc), żeby później dało się pokazać np. ile obrażeń w rotacji daje dany keystone albo proc itemu |
