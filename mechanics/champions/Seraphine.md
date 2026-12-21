# Seraphine

[Dane PBE](../../data/normalized/pbe/champions/Seraphine.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Seraphine) · [Kit](../../engine/src/combat/kits/Seraphine.ts) · [Karta](../../effects/champions/Seraphine.json) · [Testy](../../engine/tests/seraphine-soraka-smolder-swain-syndra.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → R → AA** (W tylko ręcznie). Burst **E → Q → R → AA → AA**.
- **Echo.** Każda podstawowa umiejętność (Q, W, E) daje ładunek. Przy dwóch ładunkach następna rzuca się drugi raz za darmo: efekt powtarza się 0,299 s po pierwszym (pomiar SR2: drugi cast startuje 0,049 s po końcu pierwszego i ma własne 0,25 s), a Seraphine jest zajęta do końca. Echo jest osobnym castem. **Echo stacks at the start** w panelu, domyślnie 2 (wiki: zaczyna z pełnymi).
- **Notes.** Każdy cast umiejętności daje Note na 6 s (maks. 4). Następny atak ma +25 zasięgu za Note i wystrzeliwuje wszystkie: każda 4–25 wg poziomu + 4% AP obrażeń magicznych (proc). Czasy z pomiaru SR1, względem obrażeń samego ataku: pierwsza Note 0,031 s przed nim, kolejne 0,035, 0,097 i 0,132 s po nim.
- **Q (High Note).** Cast 0,25 s, pocisk 1300 do miejsca celu. Przeciw championom i potworom obrażenia rosną do +75% z brakującym zdrowiem, pełny bonus przy 25% HP.
- **W (Surround Sound).** Efekt na początku castu: tarcza na 2,5 s. Jeśli Seraphine ma już tarczę (zawsze przy echu), po 2,5 s leczy 8–16% brakującego zdrowia. Bez obrażeń.
- **E (Beat Drop).** Cast 0,25 s, pocisk 1200. Slow 99% na 1,1–1,5 s. Cel już spowolniony dostaje root, unieruchomiony stun. Echo E samo robi root.
- **R (Encore).** Cast 0,5 s, pocisk 1600, charm 1,25 / 1,5 / 1,75 s.

## Rozbieżności PBE i wiki

- Opóźnienie echa: PBE `EchoCastDelay` 0,01 s, wiki 0,033 s, pomiar 0,049 s. Przyjęto pomiar.
- Odstęp między Notes: PBE 0,075 s z zanikiem 5%. Pomiar daje 0,066, 0,062 i 0,035 s. Przyjęto pomiar.
- AP z Note: w danych są `NoteAPRatio` 0,04 i `AutoAPRatio` 0,075. Formuła używa 0,04, tak jak wiki.

## Założenia

- Echo też daje Note (pomiar SR2).
- Czasy Notes zmierzone z jednej odległości; model trzyma je stałe względem trafienia ataku.
- Brak sojuszników: ich Notes, tarcze i leczenie z W oraz przedłużenie R nie są modelowane. Nie są też modelowane MS z W i narastający slow R.

## Miniony

- E zadaje minionom 70% obrażeń, echo też (`MinionDamageMod` 0,7 w PBE, wiki tak samo).
- Q nie dostaje na minionach premii od brakującego zdrowia. To działało już wcześniej.
- `MinionDamageMultiplier` pasywki ma w PBE wartość 1, więc Notes zadają minionom pełne obrażenia.
