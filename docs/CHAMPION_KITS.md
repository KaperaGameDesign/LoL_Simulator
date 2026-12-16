# Dodawanie championów

## Skrót dla nowego agenta

1. W `engine` uruchom `npm run kit -- <Alias>` po podstawieniu nazwy postaci. Porównaj skrypty i podzaklęcia z pomiarami w [verification/cases/combat](../verification/cases/combat/). Dla bieżącej wersji pierwszeństwo mają pomiary i dane PBE. Na wiki przeczytaj też **Notes**. Rozbieżności opisz w pliku mechanik postaci.
2. Dobierz wzorzec do konkretnej mechaniki. [Aurora](../engine/src/combat/kits/Aurora.ts) pokazuje ręczną i automatyczną detonację, [Camille](../engine/src/combat/kits/Camille.ts) reset AA i opóźnione Q2, [Akali](../engine/src/combat/kits/Akali.ts) energię i ruch. Do odnawialnych ładunków użyj [Stock](../engine/src/combat/charges.ts) jak w [Azirze](../engine/src/combat/kits/Azir.ts).
3. Rozpisz kolejność zdarzeń od kliknięcia przez koszt, start CD i lot do trafienia. Ustal osobno, co uruchamia Spellblade, co go zużywa i ile razy wchodzą on-hity. Opóźnione trafienie planuj przez `sim.at`, żeby w czasie lotu można było wykonać inną akcję. Sprawdź też AA → zaklęcie → AA pod kątem niezamierzonego resetu.
4. Przejdź [listę integracji](#kolejność-pracy) poniżej. Dopisz nowy plik testów do jawnej listy `test:kits` w [package.json](../engine/package.json). Dla wieloczęściowego zaklęcia sprawdź liczbę i czasy poszczególnych trafień. Sam poprawny wynik sumaryczny może ukryć podwójny proc.
5. Otwarte pytania zapisuj w [CHAMPION_TESTS.md](../verification/CHAMPION_TESTS.md). Podaj cel pomiaru, minimalny setup, sekwencję kliknięć i co odczytać dla każdej hipotezy. Przykład dla odnowienia Q po Q1 albo Q2 — opóźnij Q2 o 2 s i sprawdź, czy po Q2 zostało o 2 s mniej CD, czy pełny CD.

## Od czego zacząć

W folderze `engine` użyj aliasu z [danych PBE](../data/normalized/pbe/champions/). Podgląd wyłącznie czyta pliki. Działa też bez zarejestrowanego kitu.

```sh
npm run kit -- Ezreal
npm run kit -- Ezreal Q
npm run test:kits
```

Pierwsze polecenie pokazuje zasób, kartę, presety, główne skrypty i podzaklęcia. Drugie rozwija wartości konkretnej umiejętności. Ostrzeżenia o formułach dotyczą próbnego obliczenia dla rangi 1. Długość tablicy z gry nie określa liczby dostępnych rang. Przykładowo Q Ezreala ma w danych dodatkową szóstą wartość.

## Praca partiami

```sh
npm run kit:batch
npm run kit:batch -- Lux Morgana Brand
npm run kit:batch -- --tag Trait_AttackReset
```

Pierwsze polecenie liczy tagi głównych zaklęć i typy zasobów u postaci bez kitu. Drugie porównuje wybrane postacie, pokazuje nazwy formuł, pociski z prędkościami i wspólne tagi. Trzecie znajduje konkretne sloty z danym tagiem wśród postaci bez kitu. Tagi pomagają dobrać grupę do wspólnej implementacji. Przed użyciem sprawdź reguły trafienia i zasięg. Np. surowy zasięg Lux Q to 10000.

W `Kit.priority` podaj domyślne Sustained, a domyślną rotację Burst umieść na początku pliku presetów. Wspólne testy automatycznie wykonają Sustained z dystansu AA i porównają każdy Burst z Custom. Testy specyficzne dla championa skup na interakcjach i pomiarach. Pełny zestaw uruchom po partii.

## Co już działa

| Mechanika | Miejsce i przykład |
|---|---|
| Ponowne użycia i zmiana ikon | [recastWindow](../engine/src/combat/abilities.ts) obsługuje Q Aatroxa i R Ahri. `ui.stages` zawiera ikony. Numer bieżącego użycia zapisz w `span.stage`. Wartość 0 przekazana jako następny etap zamyka serię. Przy cooldownie liczonym od pierwszego użycia zachowaj `underlyingCooldown` na potrzeby redukcji. |
| Pocisk do jednego celu | [projectile](../engine/src/combat/abilities.ts) obsługuje Jinx W i Xerath E. Dystans zapisuje przy wystrzeleniu, obrażenia liczy przy trafieniu. |
| Jedno opóźnione AoE | [delayedArea](../engine/src/combat/abilities.ts) obsługuje Xerath W z wyborem środka i Jinx E z ustawianym opóźnieniem. Liczbę trafionych celów określa akcja. |
| On-hit, on-attack, CC i skalowanie proców | [Kit.hits i Sim.hit](../engine/src/combat/sim.ts). [Ezreal Q](../engine/src/combat/kits/Ezreal.ts) łączy pocisk, on-hit i on-attack. [EZ1 i EZ2](../engine/tests/pbe-ezreal.test.ts) sprawdzają interakcje na tym samym kicie co UI. |
| Znak i detonacja | [Ezreal W](../engine/src/combat/kits/Ezreal.ts) zapamiętuje kontekst rzutu przez `sim.bindCast`. Detonacja pozostaje osobnym trafieniem W, gdy wywoła ją inna akcja. |
| Zmieniony AA i przełącznik broni | [Jinx](../engine/src/combat/kits/Jinx.ts). W `rules` ustawienie `costOnAttack` wyłącza wymaganie many przy przełączeniu. Kit pobiera ją przy wystrzeleniu. `fixedCooldown` wyłącza haste. |
| Specjalne przypadki | [Katarina](../engine/src/combat/kits/Katarina.ts) obsługuje sztylety, Shunpo i kanał. [Xerath](../engine/src/combat/kits/Xerath.ts) obsługuje ładowanie Q i kolejne strzały R. |
| Leczenie i tarcze | `sim.heal`, `sim.drain`, `sim.shield`. [Lista zapowiedzianych zmian drainów](../mechanics/items_runes.md#lifebloom-crown-i-drain). |

## Kolejność pracy

1. Zapisz w `mechanics/champions/<Alias>.md` warianty umiejętności, źródła i ograniczenia. Zacznij od PBE. Wiki uzupełnia reguły, których nie widać w danych. Do gry kieruj tylko rozstrzygające pytania z konkretnym odczytem.
2. Sprawdź zasób, rangi, formy, ładunki i warunki użycia. Edytor obsługuje standardowe 5/5/5/3. Silnik rozlicza manę i brak zasobu. Energia, furia, koszty HP, inne rozkłady rang i transformacje wymagają osobnego wsparcia. Kod typu zasobu inny niż 0 lub null wymaga sprawdzenia. Dane mogą też pomijać zasób.
3. Dodaj `engine/src/combat/kits/<Alias>.ts`. Dla każdego trafienia określ `damageType`, tagi, CC, `onHit`, `onAttack` i źródło w `basis`. Używaj `sim.calc` i `sim.dv`. Dla zwykłych pocisków i AoE wybierz wspólną funkcję. Sprawdź, kiedy pobierane są statystyki. Przy innym momencie obliczeń lub przy recastach napisz własną akcję. Nie nakładaj efektów przedmiotów ręcznie drugi raz.
4. Stan walki trzymaj w danej symulacji. Pasywki wpływające na arkusz dodaj w `effects/champions/<Alias>.json`. Uzupełnij `ui.area`, `ui.params`, `ui.instant` i ewentualne `ui.extra`. Postać z formami (broń Jinx) wywołuje `sim.setForm(id)` i opisuje formy w `ui.forms` (nazwa i ikona): strona rysuje z nich wiersz „Form” na osi czasu i znacznik formy w palecie. Porównaj `preview` z symulacją, szczególnie gdy zasięg lub czas z danych nie odpowiada grze. W `notModeled` wpisz konkretne braki.
5. Testy pojedynczej umiejętności mogą korzystać z lokalnego kitu. Po rejestracji przełącz je na właściwy kit. Po przygotowaniu zestawu Q/W/E/R dodaj eksport do [KITS](../engine/src/combat/kits/index.ts). Rejestr włącza przyciski w UI i wspólne testy. Do trybu Burst dodaj rotację w `presets/burst/<Alias>.json`.
6. Uruchom `npm run test:kits`, a potem `npm test`. [Wspólne testy](../engine/tests/kits.test.ts) sprawdzają każdy zarejestrowany kit, jego rangi, zasób, cooldown z haste, dane trafień, akcje UI i dostępne presety Burst względem Custom. Testy przyjmują zwykły cast z pełną maną i celem w odległości 100. Gdy mechanika wymaga innych warunków, dodaj odpowiednią próbę.
7. Osobno sprawdź unikalne interakcje i konkretne liczby w `engine/tests/`. [Pomiary](../verification/cases/combat/) trzymaj osobno od parametrów użytych do ich odtworzenia. Przejrzyj także Sustained, log trafień i opis w arkuszu. Zgodność dwóch trybów ze sobą nie potwierdza jeszcze zgodności z grą.

## Audyt 13.12.2026

**Ładunki w edytorze rotacji.** Po wyczerpaniu ładunków przyszłe odnowienia nadpisywały czas oczekiwania widoczny na końcu Custom. Silnik zapisuje teraz cooldowny wszystkich kitów przed `runUntil(Infinity)`. Przy nowych mechanikach czasowych porównaj `endState.wait[slot]` z odstępem do startu kolejnego użycia w przedłużonej rotacji przy pełnych zasobach i w zasięgu. [Test regresji](../engine/tests/bard-azir-gangplank.test.ts) obejmuje W Barda, W Azira i E Gangplanka.

Wprowadzono wspólne reguły kosztów i haste dla przełączników, uwzględniono haste z unieruchomień w arkuszu oraz zabezpieczono import rotacji przed równoczesnym rzucaniem zwykłych zaklęć. Zakończenie symulacji domyka czas ostatniej akcji również poza raportem. Wspólne funkcje obsługują zwykły lot i opóźniony wybuch. Zasięg, momenty obrażeń, kolejność proców i wyjątki nadal wymagają sprawdzenia dla każdej umiejętności. Podgląd PBE nie generuje automatycznie logiki kitu.

## Kilka zaklęć na jednym slocie

Gdy slot ma kilka zaklęć ze wspólnym cooldownem (Hwei), zostaw akcje Q/W/E/R i opisz grupę w `Kit.ui.variants`: `{ Q: { param: 'spell', options: [{ value, label, icon? }] } }`. Paleta pokaże przyciski grupy w jednej ramce, krok zapisze wybór w polu `param`, a pierwsza opcja jest domyślna (Sustained, klawisz slotu). Hak `Kit.cooldownBase` zmienia bazowy cooldown slotu przed haste (R Irelii skraca Q, W Kindred liczy haste dopiero po strefie).

## Inny rozkład rang i formy z poziomu

`Kit.freeRanks` dodaje rangi ponad 5/5/5/3 dostępne od poziomu 1 (Mantra Karmy: `{ R: 1 }`). Edytor rang, punkty umiejętności i wspólne testy biorą je stamtąd. Postać melee, która z poziomem staje się ranged, wpisz w `RANGED_FROM_LEVEL` w `engine/src/stats.ts` (Kayle od 6). Gdy główne zaklęcie nie ma tabeli cooldownu w PBE (E Locke'a trzyma ją na podzaklęciu), zwróć ją z `Kit.cooldownBase`: korzystają z tego `startCooldown`, `cooldownOf` i wspólne testy. Ewolucje zależne od buildu licz w kicie na starcie walki z `sim.input.items` i wzrostu z poziomu (Kai'Sa).

## Etapy i stan czytany na starcie akcji

Akcja w Custom jest wywoływana, zanim wykonają się zdarzenia poprzedniej. Jeśli wybór gałęzi zależy od stanu ustawianego w zdarzeniu (etap z `recastWindow` po czasie castu, jak drugi E Lissandry), najpierw wywołaj `sim.runUntil(Math.max(sim.now, sim.busyUntil))`. Stan ustawiany synchronicznie przy pierwszym caście (gwoździe Locke'a) tego nie wymaga. Opcjonalny recast, którego Sustained nie powinien brać sam, blokuje `sustainedReady` zwracające `Infinity`. Cooldown startujący dopiero po zużyciu buffa (E Fiory, Q Locke'a): wywołaj `startCooldown` przy caście, a przy zakończeniu ustaw `cooldownUntil` od nowa z `cooldownOf`.
