# Aatrox

Źródła to [dane PBE](../../data/normalized/pbe/champions/Aatrox.json), [opis mechanik na wiki](https://wiki.leagueoflegends.com/en-us/Aatrox) i [testy silnika](../../engine/tests/recasts.test.ts). Pomiary [AT1 i AT2](../../verification/cases/combat/2026-12-13_aatrox_ahri.json) dotyczą cooldownu Q oraz redukcji CD pasywki przez W.

W Burst R → Q1 + E → W → Q2 → AA → Q3 → AA pierwszy dash rozpoczyna się w trakcie Q1. W Custom użyj Shift + E lub zaznacz opcję równoczesnego użycia. Sustained ma R → Q → E → W bez AA.

- P zwiększa zasięg gotowego AA o 50. Trafienie dodaje magiczne obrażenia od maksymalnego HP, leczy i korzysta z life stealu. Przyjęto, że AA zużywający P rozpoczyna pełny cooldown. Następne AA i trafienia umiejętności skracają go o 2 s, sweet spot o 4 s niezależnie od liczby celów.
- Q ma trzy osobne użycia. AT1 potwierdza, że pełny CD biegnie w tle i odnawia się przy każdym Q. Model liczy odstęp 1 s od początku użycia, a 4 s okna i pełny CD od końca castu. Dla Q5 bez haste po wygaśnięciu okna zostają 2 s. Każdy krok ma osobną opcję **Sweet spot**. Trafienie zwykłe i wzmocnione korzystają z QDamage i QEdgeDamage oraz kolejnych mnożników 1 / 1,25 / 1,5. Tylko sweet spot podrzuca. Przybliżone maksymalne zasięgi to 650 / 500 / 300. Wybór sweet spotu zakłada poprawne ustawienie bez testowania kształtu hitboxu.
- W zadaje fizyczne obrażenia, spowalnia i domyślnie uderza ponownie po 1,5 s. Można wyłączyć przyciągnięcie. Przybliżony czas CC przy przyciągnięciu to 0,25 s. Cel pozostaje nieruchomy.
- E resetuje AA i przesuwa postać w momencie aktywacji. Pomijamy czas przemieszczania podczas dashu. E leczy od nieokresowych obrażeń przeciw championom zgodnie z TotalEVamp.
- R wzmacnia AD i otrzymywane leczenie, daje malejącą premię MS i wydłuża się po zabójstwie. Model przybliża spadek MS dziesięcioma krokami w ciągu 3 s. Nie symuluje strachu minionów.

## Miniony

- Q zadaje minionom część obrażeń zależną od poziomu: 55 / 60 / 65 / 70% na poziomach 1 / 6 / 11 / 16 (`QMinionDamage` w PBE, wiki tak samo). Dane mają jeszcze progi na poziomach 21 i 26, poza zwykłą grą.
- W zadaje minionom podwójne obrażenia od razu i ich nie przykuwa, więc drugiego uderzenia nie ma (wiki; w danych PBE nie ma osobnej wartości). Niesprawdzone w grze.
- P działa także na miniony: obrażenia bez zmian, leczenie 25% (`PHealingMinionMod`). Na potworach pasywka w modelu nadal nie jest zużywana.
