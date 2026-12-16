# LoL tool — instrukcja dla agenta

Kalkulator buildów i symulator walki pod **PBE**. Aktualny zestaw danych i procedurę odświeżania opisuje [README.md](README.md). Rozmawiaj z użytkownikiem po polsku, teksty w UI pisz po angielsku. Czytaj pliki związane z zadaniem. Do dodania jednej postaci zwykle wystarczą poniższy przewodnik, jej dane i jeden lub dwa podobne kity.

Poradniki, propozycje zakupów i porównania run zapisuj w [builds/](builds/README.md). Wyniki i skrypty dla Aatroxa podlinkowano w [jego poradniku](builds/Aatrox/README.md).

## Zanim dodasz championa

1. Przeczytaj [docs/CHAMPION_KITS.md](docs/CHAMPION_KITS.md). Znajdziesz tam kolejność pracy, gotowe funkcje i przykłady mechanik.
2. Sprawdź wpisy dla postaci w [verification/CHAMPION_TESTS.md](verification/CHAMPION_TESTS.md), `verification/cases/combat/` i `mechanics/champions/<Alias>.md`, jeśli istnieją. Zachowaj uzgodnione uproszczenia i rotacje.
3. W `engine/` uruchom `npm run kit -- Ezreal` lub `npm run kit -- Ezreal Q`, podstawiając alias z `data/normalized/pbe/champions/`. To podgląd danych. Przy kilku postaciach pomoże `npm run kit:batch`.
4. Wartości i interakcje sprawdzaj w danych oraz pomiarach z właściwej wersji PBE. Surowe skrypty są w `data/cdragon/pbe/`. Brakujące reguły sprawdź na wiki, także w **Notes** i tabelach w dymkach. Rozbieżności zapisz przy mechanice. O test w grze proś dopiero wtedy, gdy wynik rozstrzyga konkretną niewiadomą. Podaj pytanie, minimalny setup, co odczytać i jak interpretować wynik.

## Jak wynik trafia na ekran

Ścieżki w tej sekcji są względem `engine/`. UI i narzędzia Node korzystają z tego samego silnika. Gdy wynik się nie zgadza, porównaj najpierw scenariusz wysłany przez UI z danymi wejściowymi testu.

| Obszar | Gdzie zajrzeć |
|---|---|
| Dane i statystyki | `web/model.js` przygotowuje zależności przeglądarki, `src/load-node.ts` robi to dla Node. `src/build.ts` i `src/stats.ts` liczą arkusz, `src/formula.ts` obsługuje formuły gry. |
| Wejście do walki | `scenarioFor` w `web/model.js` buduje scenariusz. `web/fight.js` przekazuje go do `runScenario` w `src/combat/scenario.ts`. W tym ostatnim pliku sprawdź agregację wyników i granice pomiaru. |
| Czas i akcje | W `src/combat/` plik `modes.ts` obsługuje automatyczne rotacje, `sim.ts` zawiera kontrakt `Kit`, stan walki i wykonanie osi czasu, `queue.ts` porządkuje zdarzenia. Ruch opisuje [docs/MOVEMENT.md](docs/MOVEMENT.md). |
| Trafienia i efekty | W `src/combat/` zacznij od `Sim.hit`, potem sprawdź `damage.ts`, `procs.ts` i w razie potrzeby `scripts/index.ts`. Dla itemów i run zacznij od [effects/README.md](effects/README.md) w katalogu głównym. |
| UI | W `web/` plik `rotation.js` obsługuje edytor akcji, `fight.js` wyniki walki, `sheet.js` arkusz, `survival.js` widok przeżywalności. Obliczenia przeżywalności są w `src/combat/survival.ts`. |

## Gdzie wpiąć nowy kit

Ścieżki poniżej są względem katalogu głównego.

- **Q/W/E/R, AA i pasywka w walce** — `engine/src/combat/kits/<Alias>.ts`. Dodaj import i wpis w [KITS](engine/src/combat/kits/index.ts). Rejestr jest wspólny dla UI, symulacji i testów. Pasywkę wpływającą na arkusz uwzględnij w `effects/champions/<Alias>.json`. Sprawdź, czy bonus nie został naliczony dwa razy.
- **Mechaniki wspólne** — sprawdź `engine/src/combat/abilities.ts` i `charges.ts`. W katalogu kitów wzorcami są Ezreal dla pocisków i on-hitów, Aurora dla automatycznego recastu, Camille dla resetu AA, Akali dla energii i ruchu, Azir dla ładunków i zmiany AA. Stan trzymaj w obrębie pojedynczej symulacji.
- **Sterowanie** — wybory dla pojedynczej akcji opisuj w `Kit.ui.params`, dodatkowe akcje w `ui.extra`, ikony kolejnych użyć w `ui.stages`. Sprawdź zgodność `preview` z rzeczywistym castem. Nowe pole scenariusza prześledź od `engine/web/state.js` przez `scenarioFor` do `runScenario`.
- **Rotacje** — Sustained bierze kolejność z `Kit.priority`, domyślny Burst to pierwszy preset w `presets/burst/<Alias>.json`. W Custom sprawdź ręczne powtórzenie tej samej sekwencji.
- **Dokumentacja** — źródła, wyjątki i uproszczenia zapisz w `mechanics/champions/<Alias>.md`, a ograniczenia widoczne w narzędziu w `notModeled`. Pomiary i pytania rozdziel zgodnie z [verification/README.md](verification/README.md).

## Przed oddaniem zmian

W `engine/` uruchom `npm run test:kits` i po zakończeniu partii `npm test`. Nowy plik w `engine/tests/` dopisz do jawnej listy `test:kits` w `engine/package.json`. Jeśli Windows blokuje procesy testowe błędem EPERM, pełny zestaw można wykonać w jednym procesie.

```sh
node --experimental-strip-types --no-warnings --test --experimental-test-isolation=none "tests/*.test.ts"
```

Wspólne testy pokrywają standardowe przypadki. Dla unikalnej mechaniki sprawdź osobno czasy i liczbę trafień, zużycie zasobu oraz procki. Przy ładunkach porównaj oczekiwanie w edytorze z faktycznym startem kolejnego castu. Po zmianie wspólnego silnika uruchom też `node --experimental-strip-types --no-warnings tools/audit.ts`. UI uruchomisz przez `npm run app`.
