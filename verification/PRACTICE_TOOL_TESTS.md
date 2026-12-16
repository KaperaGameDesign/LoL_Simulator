# Testy w Practice Tool (PBE)

## Co jeszcze sprawdzić

[Lista pytań o itemy i runy](ASSUMPTIONS.md) jest obecnie pusta. Osobno prowadzimy [testy ruchu i zasięgu](../docs/MOVEMENT.md#do-potwierdzenia-na-pbe). [Nagrania](RECORDING.md) przydają się przy pomiarach czasu.

## Wyniki z 13.12.2026

[Pomiary przedmiotów](cases/combat/2026-12-13_items.json) i [testy silnika](../engine/tests/pbe-items.test.ts) obejmują Lifebloom Crown, Wit's End, Gravescourge, Protoplasm Harness, Staff, Diadem, Helię i Dream Maker. A75 potwierdza wpływ life steal na tarczę i brak timera. A76 i A79 odtwarzają na Briar trzy pary obrażeń i MS oraz 19 przyrostów HP. W A78 znamy siłę spowolnienia i ograniczony czas pościgu. Czas samego spowolnienia nadal szacujemy z danych PBE. [Szczegóły A74–A76 i A78–A83](INTERACTIONS.md#wyniki).

A65 przyjmujemy zgodnie z zasadą HSP. A66–A73, A77 i A84 są opisane w [wynikach](INTERACTIONS.md#wyniki). [Odczyty Briar i Shena](cases/combat/2026-12-13_briar_shen.json) rozdzielają pomiary od przyjętych parametrów. A69 to decyzja o sposobie symulacji. Dla A73 zachowujemy dodawanie bonusów jako przybliżenie.

A57–A62 i A64 są w [wynikach](INTERACTIONS.md#wyniki). [Odczyty PBE](cases/combat/2026-12-13_runes_buffs.json) przechowujemy osobno od parametrów użytych do odtworzenia. Nie trzeba powtarzać tych prób. Dla Guardiana licznik „total damage blocked” nie pozwala ustalić dokładnej wartości każdej tarczy.

## Wyniki z 12.12.2026

### Katarina · A74 · Czy aktywka resetuje AA?

- [x] **Ravenous Hydra nie resetuje AA.** Między początkami zamachów minęło 1,500 s bez aktywki i 1,542 s z aktywką. Sama aktywka trwała 34 klatki (0,236 s).
- [x] **Titanic Hydra resetuje AA.** Od drugiego trafienia do obrażeń z Titanica upłynęło 0,576 s. W tej samej klatce pojawił się CD itemu. Następny AA trafił po 1,528 s, zgodnie ze zwykłym okresem 1,520 s przy 0,658 AS.

[Odczyty klatek](cases/combat/2026-12-12_katarina_a74.json) · [Testy silnika](../engine/tests/pbe-hydra.test.ts)

13.12 potwierdzono brak resetu AA także dla Tiamat, Profane Hydry i Stridebreakera.

### Ezreal · Mystic Shot

- [x] **EZ1 · Czy Q nabija oba liczniki Guinsoo i może odpalić Phantom Hit?** Tak. Pudło nie dało stacków. Trafienie dało +1 do pasywki Ezreala i +1 Seething Strike. Przy pełnym Seething Strike Q nabija też Phantom i może wywołać 2 × 30 magicznych. Wystarczyły liczniki buffów i liczby obrażeń. Łączny AS nie był potrzebny.
- [x] **EZ2 · Czy Recurve Bow dodaje pełne 15 obrażeń do Q?** Tak, +15. To osobne pytanie o siłę on-hitu.

[Odczyty Ezreala](cases/combat/2026-12-12_ezreal_ez1_ez2.json) · [Wnioski dla silnika](CHAMPION_TESTS.md#ezreal)

### Jinx · Fleet Footwork, Flash, bez Lethal Tempo

- [x] **A63 · Fleet + Statikk Shiv.** Z Last Stand. Seria 20 AA w miejscu, wspólne wyładowania na AA 1, 9 i 17. Po AA 7 było 90 ładunków, po AA 8 i 16 było 100. MS 338 → 387. Szczegóły w [wynikach](INTERACTIONS.md#wyniki).
- [x] **M1 · Hexoptics C44.** Bez Last Stand. Z daleka 151 z Fleet i bez, po Flashu w stronę celu w trakcie lotu 143, z miejsca lądowania także 143. Flash od celu dał 151 lub 302 przy krycie. Decyduje odległość przy trafieniu.
- [x] **J4 · Get Excited na rakietach.** Jinx lvl 3, Phantom Dancer i Recurve Bow. Po zniszczeniu wieży AS wzrósł z 1,083 do 1,354 (×1,25 po karze za rakiety).
- [x] **M2 · Flash i Energized.** Cztery pełne Flashe dały 32 → 48 → 65 → 82 → 98. Wynik pasuje do 400/24 za Flash z przenoszeniem reszty. Nie przesądza o innych blinkach ani dashach.
- [x] **J7 · Runaan i nakładające się eksplozje.** Potwierdzony dodatkowy splash rakiet. [Wyniki i interpretacja](CHAMPION_TESTS.md#wyniki).

## Zasada

- **Liczbom z plików PBE ufamy:** obrażenia, współczynniki, cooldowny, czasy castu i lotu, windup championów. Nie sprawdzamy ich champion po championie.
- **Wiki** jest źródłem czasów i zachowań, których nie ma w danych. Przy różnicy z danymi PBE wygrywa PBE.
- **W grze testujemy tylko zasady ogólne** (działające dla wielu championów i itemów) oraz kluczowe mechaniki championów, których nie da się wyczytać ani z danych, ani z wiki.

Wynik testu zapisujemy jako przypadek w `cases/` (format: `README.md`), a regułę w odpowiednim pliku w `mechanics/`. Zrzuty idą do `sources/screenshots/`. Nagrywanie: `RECORDING.md`.

## Zrobione (2026-12-09)

| Test | Wynik | Gdzie jest reguła |
|---|---|---|
| G1 | bonusowy AS we wzorach to ułamek | `combat_formulas.md` §2.1 |
| G2, G2b | windup = 0,3 + offset (albo cast/total), skraca się z AS w pełni | §2.3 |
| G3 | koszty many `[rank]` po przesunięciu są poprawne | `docs/DATA_MODEL.md` |
| T1 | „total attack speed” mnoży cały AS i nie wlicza się do bonusowego AS | §2.1 |
| K1, K2, K2b | sztylet Katariny: on-hit 100%; R: on-hit i on-attack 25%; część fizyczna R trafia 16 razy | `champions/Katarina.md`, §3.8 |
| Titanborn, Terminus, shardy | walka z championem 4 s / 2 s; Terminus zaczyna od Light; Health Scaling 10 → 180 | `items_runes.md` |
| S1 | Rabadon wzmacnia też AP z konwersji (Archangel's): Xerath 268 AP | `items_runes.md` |
| S2 | adaptive: większy z bonusowego AD i AP, remis → typ championa (5 buildów Katariny) | `combat_formulas.md` §3.9 |
| S3 | tenacity z Mercury's, shardu, Endless Hunger, Sterak's i Elixir of Iron mnoży się | §4.2 |
| S4 | Celerity wzmacnia też płaskie MS z butów; soft cap powyżej 415; HUD obcina MS | §4.4, `items_runes.md` |
| S5 | wzmocnienia AP dodają się (Rabadon + Blackfire Torch): Xerath lvl 1, 296 → 333 AP przy 0–4 palących się celach (2026-12-11) | `items_runes.md` |

## Pozostałe tematy i archiwum

- **Interakcje itemów i run** (I1–I14, zrobione): `INTERACTIONS.md`.
- **Katarina i Jinx** (K3–K10, J1–J7 wykonane). [Pomiary](CHAMPION_TESTS.md#wyniki) obejmują też nierozstrzygnięte szczegóły timera AA w J5.
- **Pętle statów** (Ryze AP ⇄ mana, Vladimir AP ⇄ HP): przy dodawaniu tych championów. W danych Vladimira jest wzór `ApproximateHPBonusAvoidingRecursion`, więc Riot przynajmniej w tooltipie celowo unika rekurencji.
