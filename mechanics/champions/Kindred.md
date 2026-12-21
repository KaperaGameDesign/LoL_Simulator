# Kindred

[Dane PBE](../../data/normalized/pbe/champions/Kindred.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Kindred) · [Kit](../../engine/src/combat/kits/Kindred.ts) · [Karta](../../effects/champions/Kindred.json) · [Testy](../../engine/tests/karma-kayle-kindred-kaisa.test.ts)

## Rotacje i sterowanie

- Sustained **W → E → Q → AA** (R domyślnie wyłączone). Burst **W → E → AA → Q → AA → AA**.
- **P (Mark of the Kindred).** **Marks of the Kindred** w panelu, domyślnie 4. Zasięg ataku i E: +75 od 4 znaków, potem +25 co 3 znaki, maks. +250 (25 znaków). Znaki skalują też Q (5% AS), W (1% obecnego zdrowia) i E (0,5% brakującego zdrowia).
- **Q (Dance of Arrows).** Doskok 340 jednostek z prędkością 500 + MS, **resetuje timer AA** przy lądowaniu. Jedna strzała na cel, do 3 celów, pocisk 1600. Strzała nie nakłada on-hitów i nie dodaje ładunku E. AS 35% + 5% za znak na 4 s. **Dash direction**: w bok (domyślnie, dystans bez zmian), do celu albo od celu. CD 9 s. W strefie W wynosi stałe `CDNewValue` (4–2 s), a rzucenie W skraca bieżący CD Q do tej wartości.
- **W (Wolf's Frenzy).** Natychmiastowe. Wilk atakuje sam przez 8,5 s (KI1): pierwsze ugryzienie 0,63 s po caście, kolejne co 1,8 s / (1 + 25% bonusowego AS Lamb). Obrażenia magiczne `BaseWolfDamage` + (1,5% + 1% za znak) obecnego zdrowia celu. Na potworach ×1,65, część procentowa z limitem 112,5 + 15 za znak. Haste działa tylko na CD pozostały po zakończeniu strefy (`cooldownBase`).
- **E (Mounting Dread).** Cast 0,25 s, slow 1,5 s, znak na 4 s. Każdy atak Lamb dodaje ładunek i odświeża znak. Trzeci atak wywołuje skok Wilka: `BaseBiteDamage` + (5% + 0,5% za znak) brakującego zdrowia, obie części rosną z szansą na kryt wg formuł PBE. Limit 200 części procentowej na potworach.
- **R (Lamb's Respite).** Cast 0,25 s, leczenie 4 s później.

## Pomiary

- **KI1 (2026-12-13).** Poziom 3, bez itemów: 5 ugryzień, pierwsze po około 0,63 s, kolejne co około 1,78 s. Z Phantom Dancer (AS 1,064): co 1,50–1,54 s, pierwsze po 0,76 s inną animacją, 6 ugryzień, ostatnie tuż przed końcem strefy. Model: 1,777 s i 1,531 s, 5 i 6 ugryzień. Pierwsze ugryzienie ma stałe 0,63 s, bo zależy od animacji.

## Rozbieżności PBE i wiki

- `StacksToProc` w PBE to 4, wiki i gra: trzeci atak. Przyjęto 3 ataki.

## Założenia

- Strzały Q wylatują 0,25 s po caście (czas castu podzaklęcia pocisku w PBE), pocisk 1600. Odczyt z nagrania KI2 dał 0,368 s i około 1360, ale decyzją gracza zostają dane PBE, bo początki animacji trudno odczytać. Długość doskoku 340 to środek zakresu z wiki. Skok trwa w modelu około 0,41 s, na nagraniu 0,42–0,43 s.
- Wilk zawsze atakuje główny cel, a Lamb nie wychodzi ze strefy.
- Leczenie Hunter's Vigor i próg zdrowia z R nie są modelowane.

## Miniony

- Wilk gryzie miniona tak jak championa. Premia 165% i limit obrażeń od zdrowia dotyczą potworów (wiki), więc na minionach ich nie ma. Wcześniej model stosował je do każdego nie-championa.
- Limit obrażeń E na potworach stosujemy do wszystkich nie-championów. Zdrowie miniona w linii jest za małe, żeby go osiągnąć.
