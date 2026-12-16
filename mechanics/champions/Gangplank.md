# Gangplank

[Dane PBE](../../data/normalized/pbe/champions/Gangplank.json) · [Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Gangplank) · [Kit](../../engine/src/combat/kits/Gangplank.ts) · [Testy](../../engine/tests/bard-azir-gangplank.test.ts) · [Obserwacje PBE](../../verification/cases/combat/2026-12-13_bard_azir_gp.json)

## Beczki

**E** tworzy beczkę o 3 HP. Domyślnie łączy ją z ostatnią dostępną beczką. Wyłączenie **Link to previous keg** zaczyna niezależny łańcuch. Wszystkie detonacje są rozliczane po kolei z opóźnieniem 0,33 s na ogniwo. Zbiór już trafionych celów jest osobny dla każdego łańcucha. Każdy cel otrzymuje obrażenia najwyżej raz, nawet jeśli znajduje się w kilku eksplozjach. Licznik Kegs pokazuje beczki dostępne do zaatakowania, bez tych już przeznaczonych do wybuchu.

W opcjach **Q i AA** można wybrać cel.

- **Auto** wybiera najstarszą dostępną beczkę. Atak uwzględnia windup lub lot Q i czeka na spadek do 1 HP. Gdy beczek brak, atakuje championa.
- **Hit oldest keg immediately** pozwala wcześniej obić beczkę i zapisać Spellblade. Cios przy 1 HP detonuje beczkę.
- **Champion directly** pozwala użyć AA na bohaterze, np. aby zużyć Trial by Fire przed kolejną eksplozją.

E → E → Q zadaje jedną porcję obrażeń na cel. E → E z wyłączonym połączeniem → Q → AA daje dwie. Przyjęto linię w kierunku przeciwnika, zasięg eksplozji 345 i maksymalny odstęp środków 690. Dalszy cel może dostać obrażenia dopiero od kolejnej eksplozji. Nie ma mapy, rozbrajania przez wroga ani dołączania beczek do rozpoczętej detonacji.

## Obrażenia i interakcje

- Detonacja mnoży przez crit tylko obrażenia ataku lub Q. Dodaje Spellblade i bonus przeciw championom. Całość jest fizyczna, także przy Lich Bane. Ignorowanie 40% pancerza łączy się mnożnikowo z penetracją procentową.
- Niedetonujące uderzenie zapisuje wartość Spellblade. Kolejne Spellblade ją zastępuje. Liczy się zapis na pierwszej detonowanej beczce. Na beczkach pomijamy pozostałe on-hity, w tym efekty poboczne i dodatkowe trafienia obniżające HP beczki.
- Każda eksplozja osobno odświeża Trial by Fire i premię do ruchu. Podpalenia z AA na championie zadają pełne obrażenia niezależnie, w 10 porcjach co 0,25 s. Q nie zużywa pasywki. Bezpośrednie Q ma efekty ataku i umiejętności, korzysta z wariantu ranged przy on-hit, z wyjątkiem Fleet Footwork.
- W leczy od AP i brakującego HP. Brak symulacji oczyszczania CC i dochodu z Q.
- R zakłada stałe trafianie wybranych celów. Fire at Will daje 18 zamiast 12 fal. Death's Daughter dodaje true damage po pierwszej serii. Raise Morale wzmacnia ruch, jeśli Gangplank znajduje się w strefie, oraz przez 2 s po jej zakończeniu. Wszystkie ulepszenia można włączyć jednocześnie.

Wynik ze screena przy 99,055 AD, Q4 i E2 to 99,055 + 100 + 95 = 294,055 przed pancerzem. Trzy połączone beczki trafiają dummy tylko raz.
