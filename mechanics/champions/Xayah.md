# Xayah

[Dane PBE](../../data/normalized/pbe/champions/Xayah.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Xayah) · [Kit](../../engine/src/combat/kits/Xayah.ts) · [Karta](../../effects/champions/Xayah.json) · [Testy](../../engine/tests/xayah-yone-yunara-ziggs-aphelios.test.ts)

## Rotacje i sterowanie

- Sustained **W → Q → E → AA** (E dopiero przy trzech piórach, R tylko ręcznie). Burst **W → Q → AA → AA → R → E**: dziewięć piór wraca naraz.
- **Clean Cuts.** Każda umiejętność daje 3 ładunki (maks. 5, 8 s). Atak z ładunkiem przebija pozostałe cele i zostawia pióro na 6 s.
- **Q (Double Daggers).** Dwa sztylety, każdy zostawia pióro. Drugi i dalsze cele dostają mniej. Cast skraca się z bonusowym AS.
- **W (Deadly Plumage).** Bez czasu castu, AS na 4 s, reset ataku. Każdy atak uderza drugi raz za 25% swoich obrażeń.
- **E (Bladecaller).** Przy szybkim Q → E bez piór na ziemi model czeka na pierwsze pióro Q. Przywołuje **wszystkie** pióra leżące na ziemi: z ataków, Q i R. Każde kolejne pióro zadaje o 5% mniej (minimum 10%). Trzecie pióro unieruchamia na 1,25 s. Opcja **Feathers that hit** ogranicza liczbę trafień.
- **R (Featherstorm).** 1,5 s bez akcji, pięć piór zostaje na ziemi.

## Rozbieżności PBE i wiki

- Cast Q: 0,25 s minus 0,0007 s za każdy 1% bonusowego AS, minimum 0,1 s (PBE). Pomiar XA2 to potwierdza: 0,174 s przy około 109% bonusowego AS.
- R: PBE 1,25 s niewrażliwości, wiki 1,5 s blokady akcji. Model: 1,5 s bez akcji.

## Założenia

- Pomiar XA1 (2026-12-14, 525 jednostek): sztylety Q trafiają 0,35 s i 0,6 s po końcu castu, pióra E wszystkie naraz 0,368 s po użyciu E. Model: sztylety wylatują 0,2 s i 0,45 s po caście i lecą 3500 (podział na opóźnienie i lot dopasowany do jednego dystansu); pióra wracają po 0,25 s z prędkością 4000 z około 1000 jednostek od Xayah.
- Progi przebicia Clean Cuts (poziomy 1 / 7 / 13) przyjęte z wiki.
- Wszystkie pióra leżą za celem, więc każde wraca przez niego.

## Miniony

- E: każde pióro zadaje minionom 50% obrażeń (`MinionMultiplier` 0,5 w PBE, wiki tak samo). Redukcja za kolejne pióra w ten sam cel działa bez zmian.
