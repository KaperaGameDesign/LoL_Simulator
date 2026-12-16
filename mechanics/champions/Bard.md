# Bard

[Dane PBE](../../data/normalized/pbe/champions/Bard.json) · [Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Bard) · [Kit](../../engine/src/combat/kits/Bard.ts) · [Testy](../../engine/tests/bard-azir-gangplank.test.ts) · [Obserwacje PBE](../../verification/cases/combat/2026-12-13_bard_azir_gp.json)

## Chimes i Meeps

**Chimes collected** obejmuje wszystkie zebrane dzwonki. **Recent Chimes (speed stacks)** określa, ile z nich nadal daje MS na początku walki. Domyślnie oba pola mają 0. Limit świeżych dzwonków to mniejsza z wartości 10 i liczby zebranych. Pierwszy daje 24%, każdy kolejny 14%, maksymalnie 150%. Premia wygasa po 20 s albo po pierwszym trafieniu. W przypadku Swiftmarch silnik przelicza adaptive force po rozliczeniu tego trafienia i Meepa.

Bard zaczyna z kompletem Meepów. Podstawowa pojemność to 1. Kolejne progi to 10, 30, 50, 65, 80, 90, 95, 100. Odnowienie jednego trwa 8 s, o sekundę krócej od każdego z progów 20, 40, 55, 70. Atak zużywa jednego Meepa przy wypuszczeniu pocisku. W edytorze widać stan po ostatnim kroku. Na osi czasu widać także odnowienia.

P zadaje 30 + 6 za każde pełne 5 Chimes + 40% AP. Od 5 spowalnia. Od 15 można wskazać cele w obszarze AA. Poszerzenie stożka od 35 nie dobiera automatycznie kolejnych celów. Pierwszy cel otrzymuje obrażenia umiejętności, pozostałe AoE. Meep liczy się oddzielnie przy Electrocute.

## Pozostałe akcje

- **Q** domyślnie spowalnia. Zaznaczenie ściany lub wskazanie drugiego celu daje stun. Limit wynosi dwa cele.
- **W** pozwala wybrać sojusznika i opóźnienie podniesienia do 5 s. Leczenie rośnie liniowo. Kolejne premie ruchu sumują się i osobno wygasają. Brak trwałej mapy kapliczek.
- **E** domyślnie otwiera portal. Dodatnia długość przejazdu symuluje przejście w kierunku celu.
- **R** modeluje lot i 2,5 s stazy przeciwnika. Rotacja czeka na jej koniec. Pomijamy rzucanie Q tak, aby trafić przy wyjściu, oraz ochronę sojuszników.
- Dzwonki są stanem sprzed walki. Nie symulujemy zbierania w trakcie, zdobywania doświadczenia ani przywracania many z kolejnych dzwonków.
