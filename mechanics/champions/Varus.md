# Varus — PBE 27.1

Źródła to lokalne skrypty 17.1.8488180 oraz przekazane zrzuty [League Wiki, Varus](https://wiki.leagueoflegends.com/en-us/Varus) z sekcjami Notes. [Testy modelu](../../engine/tests/varus.test.ts) sprawdzają implementację. [Pomiary VA1 i VA2](../../verification/cases/combat/2026-12-22_varus.json) potwierdzają kolejność obliczania aktywu W i spadek obrażeń Q.

## Rotacje

- Sustained ma priorytet W → Q → E → AA. W uzbraja się, gdy Q jest dostępne. Z wyuczonym W i AA na liście Q i E czekają na trzy stacki oraz trafienie poprzedniego detonatora. Bez AA na liście zaklęcia nie czekają na stacki. R można dodać ręcznie.
- Burst domyślnie wykonuje trzy AA i w pełni naładowane WQ. Pozostałe presety to R → 0,7 s → WQ, samo WQ i dwie detonacje z E, a potem krótkim WQ.
- Custom pozwala wybrać czas ładowania, liczbę jednostek przed pierwszym celem i liczbę celów. Podczas testowania pojedynczego celu za falą ustaw Units before first target. Wartość 0 w Charge oznacza natychmiastowy strzał.

## Mechaniki i uproszczenia

- Living Vengeance można ustawić w arkuszu na 0 (brak), 1 (zabicie jednostki) lub 2 (udział w zabójstwie championa). Symulacja zaczyna z pełnym czasem wybranego buffa. PBE wyznacza AS i czas trwania z poziomu. Konwersja do AD i AP korzysta z bieżącego bonusowego AS. Wzmocnienie po zabiciu championa ma pierwszeństwo i podnosi limit AS do 3,33. Osobne timery zachowują czas pozostały po zabiciu miniona podczas wzmocnienia.
- Q pobiera manę na początku i uruchamia CD przy wypuszczeniu. Zgodnie z Notes zasięg z promieniem rośnie od 895 o 140 co 0,25 s do 1595 po 1,25 s. Opis główny wspomina też 1,5 s. Bez ustawionego czasu Varus ładuje tylko do wymaganego zasięgu. Prędkość pocisku 1900. Obrażenia, detonacja i zwrot CD rosną liniowo do 170%. Każda przebita jednostka pozostawia 85% poprzednich obrażeń fizycznej strzały, do minimum 33% wyjściowych obrażeń od siódmej przebitej jednostki (VA2). Cele leżą na tej samej linii w tej samej odległości. Po 4 s bez strzału wraca połowa many, model zakłada pełny CD. Nie symulujemy spowolnienia strzelca ani blokady aktywów itemów.
- W nakłada Blight na konkretnym celu na 6 s, także przez powtórki on-hit. Q, E i R zużywają wszystkie stacki. Na championach i epickich potworach każdy zwraca 11% całkowitego CD Q/W/E po haste, z mnożnikiem ładowania Q. Limit przeciw potworom to 120 za stack przed mnożnikiem i 360 dla aktywu. W samo nie uruchamia Spellblade. Model rozlicza strzałę, Blight i na końcu aktyw od brakującego HP. W można kliknąć przed Q lub równocześnie na początku ładowania. Edytor nie ma dowolnego przesunięcia w oknie 0,85 s. Ponowne W po sekundzie anuluje buff, niewykorzystane W wygasa po 5,5 s. Po obu przypadkach pozostaje sekunda CD. Zużyte W zaczyna pełny CD po ładowaniu.
- E trafia 0,5 s po zakończeniu castu 0,2419 s, spowalnia na 4 s i ponownie sprawdza Blight po 0,3 s. Zakładamy pozostanie celu w strefie. Nie obniżamy leczenia przeciwnika.
- R leci z prędkością 1500 po caście 0,2419 s, detonuje stare stacki i nakłada nowe po 0,65 / 1,20 / 1,75 s według Notes (w skrypcie pole odstępu ma 0,5 s). Bez W przyjmujemy bazowe 2,5% z Notes zamiast technicznego indeksu 0. Pozostali wybrani championi dostają R po 2 s. Model zakłada pełny root i jedną falę rozprzestrzenienia, bez tenacity, oczyszczenia i wyjścia poza zasięg.
