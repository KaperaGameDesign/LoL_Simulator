# Widok Lane: fale, gold, poziomy i miniony jako cel

Opis modelu z `engine/src/lane.ts` (strona: `engine/web/lane.js`, testy: `engine/tests/lane.test.ts`). Liczby minionów i ekonomii pochodzą z [economy_minions_gold_xp_turrets.md](economy_minions_gold_xp_turrets.md) §1 i §3.1 oraz z [datamined_sr_constants.md](datamined_sr_constants.md).

Oznaczenia: ✔ z plików gry, 📖 z wiki, ❓ założenie bez pomiaru.

## Fale

| Co | Wartość | Źródło |
|---|---|---|
| Pierwsza fala | spawn 0:30 | 📖 |
| Odstęp | 30 s do 14:00, 25 s od 14:00, 20 s od 30:00 | 📖, konfiguracja w plikach pokazuje stałe 30 s ❓ |
| Skład | 3 melee, 3 caster; cannon w co trzeciej fali | 📖 |
| Cannon od 14:00 | w co drugiej fali, zastępuje jednego melee | 📖 |
| Cannon od 25:00 | w każdej fali | 📖 |
| Dojście na środek linii | 23 s po spawnie na midzie, 33 s na bocznej | ❓ dawne czasy spotkania fal, niezmierzone na PBE |

Widok kończy się na fali ze spawnem o 30:00.

## Miniony

Indeks ulepszenia fali ze spawnem w sekundzie `t`: `n = 1 + floor((t − 30) / 90)`.

| Typ | HP | Limit HP | XP | Gold |
|---|---|---|---|---|
| Melee | 430 + 35·n | 1550 | 62 | 20 |
| Caster | 275 + 9·n | 600 | 31 | 14 |
| Cannon | 750 + 85·n | 5850 | 75 | 50 + floor((t − 30) / 90) |

Pancerz i MR wynoszą 0. Wyjątek: pancerz melee od 6. ulepszenia rośnie według `0,085·(n−6)·(n−5)/2`, do 20 (📖 surowy infobox, ❓ niesprawdzone w grze).

Rekord melee strony Order w plikach różni się od strony Chaos i od wiki (440 HP, 57,6 XP, 18,6 golda zamiast 430, 62 i 20). Widok używa wartości 430, 62 i 20. ❓ Do sprawdzenia w grze.

## Gold i poziom

- Start 500 golda. Dochód pasywny 2,04 na sekundę od 1:05.
- Champion jest sam na linii i dobija każdego miniona: 100% golda i XP każdej fali.
- Fala daje gold i XP po swoim wierszu. Wiersz pokazuje stan w chwili dojścia fali.
- Łączne XP na poziomy 2–18: 280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440, 13020, 14700, 16480, 18360 (✔ krzywa CLASSIC).
- Przy tych założeniach poziomy 2, 3, 6, 9 i 11 wypadają na falach dochodzących o 1:53, 2:23, 5:23, 9:23 i 13:23 na midzie.

## Zakupy

Zakup w wierszu fali następuje przed tą falą. Cena to koszt złożenia plus brakujące składniki, liczone w głąb receptury. Posiadane składniki znikają z ekwipunku. Limit to 6 slotów. Gold może zejść poniżej zera: wiersz pokazuje wtedy brakującą kwotę. Sprzedaży nie ma.

Przedmioty ze stackami (Tear, Dark Seal, Heartsteel) zaczynają bez stacków.

## Kolejność umiejętności

Domyślnie: R, gdy tylko można, po jednym punkcie w Q, W i E, potem Q, W i E do maksimum. Limity rang jak w kalkulatorze (`maxRank`: 5/5/5/3, z wyjątkami kitów, np. Udyr i Aphelios). Punkt niezgodny z limitem nie jest wydawany.

## Rotacja na minionie

Każda fala uruchamia tę samą listę akcji trzy razy: na casterze, melee i cannonie, każdy od pełnego HP, z poziomem, rangami i przedmiotami z tego wiersza. Walka kończy się ze śmiercią miniona. Umiejętność bez rangi daje ostrzeżenie zamiast wyniku.

Cel-minion ma pole `minion` (`engine/src/combat/damage.ts`) i nie jest championem. Skutki:

- **Runy** nie działają na miniona, chyba że karta mówi inaczej (`targets`, opis w `effects/README.md`). Wyjątki oznaczone `all`: Fleet Footwork, Axiom Arcanist, Nimbus Cloak, Absorb Life.
- **Przedmioty** działają, chyba że ich opis w grze wymaga championa. Oznaczone `champions`: m.in. Hextech Alternator, Stormsurge, Eclipse, Horizon Focus, Heartsteel, The Collector, Carve z Black Cleaver, Bloodletter's Curse, Liandry's Suffering, Muramana, Lord Dominik's.
- **Bonusy przeciw minionom** (`minions`): 5 obrażeń fizycznych przy ataku z Doran's Ring, Doran's Shield i Tear of the Goddess; Statikk Shiv zadaje minionom 90 zamiast 60.

## Reguły minionów w kitach

Kity stosują osobne reguły, gdy cel ma pole `minion`. Wartości pochodzą z danych PBE, a tam, gdzie danych nie ma, z wiki. Żadna nie była mierzona w grze. Szczegóły i rozbieżności są w sekcji „Miniony” w `mechanics/champions/<Alias>.md`, testy w `engine/tests/minion-kits.test.ts`.

| Champion | Reguła na minionie |
|---|---|
| Aatrox | Q 55/60/65/70% na poziomach 1/6/11/16; W podwójne obrażenia bez drugiego trafienia (📖); pasywka działa, leczy 25% |
| Ahri | płomień W zadaje podwójnie poniżej 20% HP |
| Aphelios | splash Infernum 23%, od 9. poziomu 30% (📖) |
| Aurora | powrót Q 40% |
| Gwen | Q 80%, poniżej 20% HP 1100%; pasywka bez limitu, z bonusem poniżej 40% HP |
| Hwei | QW 50%; QE i lawa 60% |
| Kai'Sa | każdy pocisk Q pełne obrażenia, podwójne poniżej 35% HP |
| Katarina | podniesienie sztyletu bez on-hitów (📖) |
| Kindred | ugryzienia Wilka jak na championie |
| LeBlanc | Q +10 (+8 na poziom) na trafieniu sigila, także skopiowane Q (📖 V13.5) |
| Malzahar | Voidlingi ×3 w miniona z Malefic Visions (📖 warunek); tik E dobija poniżej progu |
| Mel | E 50%; płaska część Overwhelm 55% |
| Seraphine | E 70% |
| Smolder | R 50% |
| Udyr | minimum na błyskawicę przebudzonego Q; tiki burzy R 50/60/70/80% |
| Viktor | wstrząs wtórny E 50% (tylko PBE, wiki nie ma tej reguły ❓) |
| Volibear | E z limitem obrażeń |
| Xayah | pióra E 50% |
| Yone | W ma minimum 40–410 według poziomu |
| Yunara | rozprysk Q 250% poniżej 30% HP; W 50/75/100% na poziomach 1/9/13, tik dobija |

Wcześniej poprawne: Ezreal R, Irelia Q, Swain W, Viego Q. Pominięte: leczenie, mana, gold i stacki z minionów. Umiejętności celowane tylko w championów (Veigar R, Malzahar R, Syndra R i podobne) nie są blokowane i na minionie nadal pokazują obrażenia.

## Czego nie ma

- obrażeń od minionów, wieży i przeciwnika, czyli stanu HP championa;
- dzielenia XP w duecie i niepełnego CS;
- zabić, asyst, płyt wieży, celów mapy, dżungli;
- obrażeń obszarowych rozłożonych na całą falę (rotacja trafia jednego miniona);
- many i cooldownów między falami (każda fala zaczyna z pełną maną i gotowymi umiejętnościami);
- „Minion Slayer” z patcha 26.9 (❓ źródło efektu niejasne).
