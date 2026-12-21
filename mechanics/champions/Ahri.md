# Ahri

Źródła to [dane PBE](../../data/normalized/pbe/champions/Ahri.json), [surowe parametry pocisków](../../data/cdragon/pbe/game/data/characters/ahri/ahri.bin.json), [opis mechanik na wiki](https://wiki.leagueoflegends.com/en-us/Ahri) i [testy silnika](../../engine/tests/recasts.test.ts).

Burst R → E → Q → W → R → AA → R. Sustained R → E → Q → W → AA.

- P leczy po zabójstwie championa przez ChampionHeal jako drain. W tej symulacji zabicie celu przez postać oznacza takedown. Asysty i stosy z farmienia pozostają poza modelem.
- Q ma zasięg 970. **Orb hits** pozwala wybrać obie fazy, tylko wylot (magiczne) lub tylko powrót (nieuchronne). Każda faza używa TotalDamage. Wylot zwalnia z 2500 do 400, powrót przyspiesza od 60 do 2600. Czas trafienia wynika z dystansu w chwili wypuszczenia i parametrów AcceleratingMovement. Późniejsze przemieszczenie Ahri nie przelicza toru powrotnego.
- W ma trzy płomienie i malejącą premię MS. Dla jednego celu kolejne płomienie zadają po 40%. Dla grupy rozdzielamy płomienie kolejno, bez modelu pozycji orbitalnych. Zasięg wynosi 550 lub 725 po E albo AA. Poza zasięgiem ponawiamy sprawdzenie przez czas życia płomieni.

  [AH1](../../verification/cases/combat/2026-12-13_aatrox_ahri.json) kalibruje W na jednym celu. Bez wcześniejszego E lub AA przyjmujemy start lotu po 0,54 s, prędkość 1400 i odległość pomniejszoną o promień orbity 150. Pierwsze dwa trafienia dzieli 1/6 s, kolejne 35–140 ms w zależności od szacowanego czasu lotu. To przybliżenie dla nieznanych kątów orbity i dystansów, nie dokładny wzór z gry. Dla celu po E lub AA zostają opóźnienia InitialDelay i SecondaryDelay z PBE.
- E ma zasięg 975 i prędkość 1550. Trafienie nakłada charm na czas z CharmDuration. Ruch celu w trakcie charm pozostaje poza modelem.
- R zużywa 100 many i uruchamia pełny cooldown od pierwszego użycia. Każde kliknięcie wykonuje jeden dash z minimalnym odstępem 1 s. Okno trwa 15 s. Zabójstwo w oknie daje dodatkowy dash, maksymalnie trzy dostępne. Wydłużenie o 10 s ograniczamy do 15 s pozostałego okna. Prędkość dashu to 1200 + MS. Dash w przód może przejść przez cel. Z miejsca lądowania lecą pociski do maksymalnie trzech celów w promieniu 600.

## Miniony

- W: płomień zadaje podwójne obrażenia minionowi poniżej 20% zdrowia (`MinionBonusDamageMultiplier` 2 i `MinionBonusDamageThreshold` 0,2 w PBE, wiki tak samo). Próg sprawdzamy osobno przy trafieniu każdego płomienia.
- Leczenie Essence Theft z zabitych minionów (`MinionHeal`) nie jest modelowane.
