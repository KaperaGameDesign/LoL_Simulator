# Akali · ruch, energia i pasywka

[Kit](../../engine/src/combat/kits/Akali.ts) · [Testy](../../engine/tests/akali.test.ts) · [Pytania do PBE](../../verification/CHAMPION_TESTS.md)

Burst **Q → AA → R1 → E1 → E2 → W → AA → R2 → Q → AA**. Sustained **R → Q → E → W → AA**. Każde użycie E i R wymaga osobnego kroku.

## Co widać na PBE

[Pomiary z HUD-u](../../verification/cases/combat/2026-12-13_akali.json) pochodzą z nagrania 144 FPS na poziomie 6. Ikonę sprawdzano co trzy klatki. Podane czasy obejmują decyzje gracza.

| Fragment | Obserwacja |
|---|---|
| 2,9–4,6 s | Po dalekim Q wzmocnienie widać od ok. 3,17 s. Wystarcza krótki krok za granicę. |
| 6,5–9,1 s | Po bliskim Q trzeba odejść. Wzmocnienie pojawia się ok. 7,71 s. |
| 10,9–13,1 s | E1 i E2 dają jedno ciągłe okno wzmocnienia aż do AA. |
| 17,98–20,06 s i 20,77–22,96 s | Po R1 i R2 widać osobne okna. Między nimi gracz zużywa wzmocnienie. |
| 27,7–29,65 s | Po Q z bliska gracz używa E. Wyjście zapewnia odskok, bez osobnego marszu przed E. |

## Sterowanie

Zwykły przycisk **AA**. W opcjach kroku i w Sustained wybór zachowania.

- **Auto** domyślnie. Gdy wzmocnienie już działa, podejdź tylko na zasięg AA. Gdy jest sam ring, zaplanuj wyjście i powrót. Bez ringa wykonaj normalny atak. Jeśli wzmocnienie jest nieosiągalne przed wygaśnięciem, nie wykonuj zbędnego objazdu.
- **Fastest AA** atakuje najwcześniej jak można, bez celowego wychodzenia. Gotowa pasywka zawsze się zużywa.
- **Empowered only** wymaga pasywki. Jeśli nie da się jej uzyskać, pomiń krok z ostrzeżeniem. Nie czekaj bez końca i nie zamieniaj go po cichu na zwykły AA.

Odrębne **Exit ring** w Custom pozwala przygotować pasywkę bez wydawania AA. **Q → E1** nie wymusza marszu po Q. W trybie stania w miejscu nie wolno automatycznie chodzić. Na osi czasu pomarańczowy odcinek oznacza wyjście, a zielony odcinek podejście. Koszt wyjścia w czasie walki to opóźnienie ponad i tak wymagany cooldown ataku.

## Model i uproszczenia

1. Ring i gotowa kama są osobnymi stanami. Zgodnie z [wiki](https://wiki.leagueoflegends.com/en-us/Akali) ring trwa 4 s, a po wyjściu jest 4 s na atak. Podczas wzmocnienia nowe trafienia nie tworzą kolejnego ringa. Premia do MS działa kierunkowo do 2 s na każdym etapie. Bazowy zasięg AA 125, wzmocniony 250 bez innych modyfikatorów.
2. Próg wyjścia to zasięg Q z danych PBE plus 25 jednostek. Wiki podaje promień ringa 500 i przesunięcie −120. Na screenach wskaźnik Q ma około 300 px, a różnica promieni obu AA to około 69 px na 125 jednostek zasięgu. Daje to orientacyjnie 540–550 jednostek dla Q. Perspektywa i hitboxy ograniczają dokładność. Model pomija kąty, teren i rzadkie natychmiastowe wyjście po Q. Slow przyjmujemy od 475.
3. E1 w typowym trafieniu w cel z nagrania, R1 i R2 przeprowadzają Akali przez granicę. E2 zachowuje gotową kamę. Dystans do AA wynika z miejsca lądowania. Skok przez cel może skończyć się w tej samej odległości, w jakiej się rozpoczął.
4. Wyjście i powrót zużywają czas, jednocześnie odnawiają się AA, energia i cooldowny. Każda zmiana MS aktualizuje czas pozostałego marszu. Droga daje Energized raz, również gdy włączony jest kite. Po wygaśnięciu kamy przed AA silnik ponownie sprawdza zasięg.
5. [PBE](../../data/normalized/pbe/champions/Akali.json) zawiera zasób typu 1, 200 energii i 10/s. Energia jest niezależna od many. Regeneracja jest ciągła, również z [blue buffem](https://wiki.leagueoflegends.com/en-us/Crest_of_Insight). Presence of Mind zwraca energię. Na filmie po W widać 300/300. W oddaje energię w czterech porcjach przez 0,4 s. Zakładamy pozostanie w dymie na potrzeby wydłużenia W przez ataki i umiejętności. Symulacja nie odtwarza niewidzialności, ruchu podczas castu W ani E na dym.
6. Obrażenia pasywki pochodzą z AkaliP. E1 i E2 dzielą jeden koszt. E1 można spudłować. Pełny CD E liczymy od E1, R od R2 lub wygaśnięcia okna. R2 skaluje się z brakującym HP każdego trafionego celu osobno. Doskoki są liniowe i nie nakładają się na inne akcje.

## Q → Auto na 6. poziomie

Symulacja bez przedmiotów i run, 345 bazowego MS, nieruchomy cel, gotowy AA. Odległość wyjścia wynosi max(0, 575 − dystans przy trafieniu). Powrót do 250 zajmuje około 0,69 s. Ostatnia kolumna uwzględnia też cast Q i windup AA.

| Dystans przy Q | Droga na zewnątrz | Czas wyjścia | Od rozpoczęcia Q do obrażeń AA |
|---|---|---|---|
| 550 | 25 | 0,05 s | 1,19 s |
| 500 | 75 | 0,16 s | 1,30 s |
| 125 | 450 | 0,96 s | 2,10 s |
| 0 | 575 | 1,22 s | 2,36 s |

Dystans 0 oznacza bezpośredni kontakt w modelu. Po E2 z gotową kamą kolejny AA nie wymaga wyjścia. Wiersz 0 dotyczy Q bez gotowej kamy.
