# Ruch w symulacji

Stan z 12 grudnia 2026. [Audyt](AUDIT_2026-12-12.md) opisuje sytuację przed zmianami. Nazwy ustawień i parametry JSON są w [README](../README.md#ruch-i-porównanie-obrażeń).

## Czas i odległość

- Silnik zna odległość do nieruchomej grupy oraz długość drogi przebytej pieszo. Podejście zmienia obie wartości. Kiting po łuku zwiększa tylko przebytą drogę. Flash i Rocketbelt skracają dystans maksymalnie o 400 i 275. Do Energized wliczamy chód i dystans Flasha, bez zwiększania licznika Walked za blink.
- Ruch po AA może się zacząć po windupie i opóźnieniu 0–2000 ms. Wartość 150 oznacza 0,15 s po wypuszczeniu pocisku. Przy AS 1, windupie 0,2 s i MS 360 idealny ruch między AA daje 288 jednostek. Po dodaniu 150 ms zostaje 234. Długi delay może wyzerować okno ruchu. Kolejny atak nadal może wystartować zgodnie z timerem.
- Ruch ustaje na czas blokady akcji. Po łuku poruszamy się najwyżej do gotowości następnego AA, także gdy ostatni pocisk jest jeszcze w locie. Postać idąca do celu może dalej iść po zakończeniu cooldownu. Silnik sprawdza prędkość, dystans, dostępność akcji i RFC przy kolejnych zdarzeniach. Decyzję o podejściu podejmuje dla następnej akcji, bez przewidywania dalszej rotacji.
- Każde 24 jednostki marszu dają 1 stack Energized. Niewykorzystany ułamek przechodzi między odcinkami. Licznik jest wspólny dla Fleet i itemów. Start z pełnym ładunkiem można zmienić w pre-stackach. Zasięg AA sprawdzamy przy rozpoczęciu ataku, czas lotu liczymy od wypuszczenia, a modyfikator Hexoptics C44 od odległości przy trafieniu.
- Heartsteel odlicza od wejścia w promień 700. Opcja rozpoczęcia z ładunkiem pomija czas ładowania. Immolate sprawdza zasięg na każdym ticku.
- Linki v1 zachowują stały dystans i tryb Legacy. Panel zawsze pokazuje wynik dla głównego celu oraz osobną sumę po trafieniu dodatkowych celów. Pomija dawny wybór `primaryOnly` z linków i zapisów. Stary lokalny dystans 600 traktujemy jako domyślny, bo zapis v1 nie rozróżnia ręcznie wpisanego 600. Inne wartości pozostają stałe. Odświeżenie zachowuje buildy. Po Clear build można użyć Undo przed kolejnym przeładowaniem.

## Rozbudowa i weryfikacja

Kod ruchu jest w [movement.ts](../engine/src/combat/movement.ts). W kitach używaj `sim.begin(name, slot, range)` i `sim.basicAttack()`. Wartość domyślna zasięgu w `begin` oznacza brak ograniczenia, np. dla buffa na sobie. W kartach aktywów `activeRange` przyjmuje liczbę, odwołanie do dataValues albo `"summoner"`. Ruch do celu opisuje `toward` w akcji `moved`. Sam konstruktor niskopoziomowy `Sim` zachowuje domyślnie `legacy`. Nowe scenariusze uruchamiaj przez `runScenario`.

Testy obejmują [ruch i regresje](../engine/tests/movement.test.ts) oraz [migrację ustawień](../engine/tests/web-state.test.ts). Z folderu `engine` uruchom `npm test`. Dodatkowe próby dla kart i championów wykonuje `node --experimental-strip-types --no-warnings tools/audit.ts`.

### Potwierdzone na PBE

[Pomiary Jinx](../verification/INTERACTIONS.md#wyniki) z 12 grudnia potwierdzają wspólny cykl Fleet + Statikk w miejscu (A63) oraz użycie dystansu przy trafieniu przez C44 (M1). Po Flashu w locie do celu wynik wyniósł 143, tak jak przy strzale z miejsca lądowania. Z daleka było 151. Dystanse w [teście](../engine/tests/pbe-jinx.test.ts) są przykładowe.

[M2](../verification/cases/combat/2026-12-12_jinx_j4_m2_j7.json) — przy czterech pełnych Flashach licznik zmienił się 32 → 48 → 65 → 82 → 98. Model przenosi resztę z dzielenia dystansu przez 24. Przy krótszym Flashu przyjmujemy rzeczywiste skrócenie dystansu w symulacji.

### Do potwierdzenia na PBE

1. **Czy ruch po łuku przy stałym dystansie przyspiesza Energized?** Zacznij od zera. Porównaj licznik po tej samej liczbie AA w miejscu i przy kitowaniu po łuku. Wystarczą liczba AA i oba odczyty poniżej 100.
2. **Czy AA ładuje Energized już przy wystrzale, czy dopiero przy trafieniu?** Stojąc w miejscu, obserwuj licznik przy jednym AA z maksymalnego dystansu. Wystarczy „w locie” albo „po trafieniu”.
3. **Które przemieszczenia ładują Energized?** Sprawdź dowolne z nich — krótki Flash, Rocketbelt lub E Katariny. Podaj licznik przed i po, bez chodzenia, AA ani trafiania przeciwnika. Przy E można użyć sztyletu z dala od celu.
4. **Czy cel na granicy zasięgu dostaje obrażenia?** Dla R Katariny, E do sztyletu lub aury pokaż pozycje i wskaż, który cel został trafiony. Tu przyda się screen ze wskaźnikiem zasięgu.

### Ograniczenia modelu

Rocketbelt i E Katariny nie ładują obecnie Energized. Rocketbelt przyjmuje 275 doskoku i 1050 lotu. Q Katariny zakłada sztylet w pobliżu celu, W pamięta dystans przy użyciu, ręczne podniesienie zakłada osiągalny sztylet. Powrót do sztyletu za postacią jest uproszczony.

Model domyślnie zatrzymuje postać na czas zajętości. Ruch podczas ładowania Q Xeratha, ponowne nabijanie Momentum, część premii do MS, poruszający się przeciwnik, kolizje i geometria 2D pozostają poza tym modelem.
