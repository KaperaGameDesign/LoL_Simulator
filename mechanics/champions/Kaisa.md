# Kai'Sa

[Dane PBE](../../data/normalized/pbe/champions/Kaisa.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Kai%27Sa) · [Kit](../../engine/src/combat/kits/Kaisa.ts) · [Karta](../../effects/champions/Kaisa.json) · [Testy](../../engine/tests/karma-kayle-kindred-kaisa.test.ts)

## Rotacje i sterowanie

- Sustained **E → W → Q → AA** (R domyślnie wyłączone). Burst **W → R → AA → Q → AA → AA**.
- **Ewolucje (Living Weapon).** Kit liczy je sam na starcie walki z buildu: staty z itemów plus wzrost z poziomu. Runy, shardy i adaptive force się nie liczą (KS2: poziom 18 z dwoma shardami AD pokazuje Q 44,2/100, W 0/100, E 30,6/100%). Q: 100 AD. W: 100 AP. E: 100% AS. Ewolucję widać jako pasek buffa „… evolved", w nazwie akcji i w notatce „Living Weapon" na początku logu.
- **P (Plasma).** Atak nakłada 1 ładunek, W 2 (3 po ewolucji), maks. 4, trwają 4 s. Każde nałożenie zadaje `PBaseDamage` + `PCurrentPerStackDamage` za każdy ładunek już na celu. Piąte nałożenie zużywa ładunki i zadaje 15% (+6% za 100 AP) brakującego zdrowia, limit 400 na potworach. Ładunki nakładane są po jednym: przy 4 ładunkach W wywołuje wybuch i zostawia 1 ładunek (2 po ewolucji). Powtórzony on-hit (Dusk and Dawn, Rageblade) nakłada kolejny ładunek.
- **Q (Icathian Rain).** Natychmiastowe, nie blokuje ataków. 6 pocisków, 12 po ewolucji. Pierwszy zadaje pełne obrażenia, kolejne 25%. Czasy trafień od castu z KS1. **Missiles that hit the target** (domyślnie wszystkie).
- **W (Void Seeker).** Cast 0,4 s, pocisk 1750. Po ewolucji trafienie championa zwraca 75% pełnego CD.
- **E (Supercharge).** Ładowanie `TotalCastTime` z PBE: 1,2 s − 0,4 s × AS, minimum 0,6 s. W tym czasie Kai'Sa nie atakuje, ale może rzucić Q. Potem `AttackSpeedBonus` AS na 4 s. Każdy atak skraca CD E o 0,5 s. CD biegnie od castu.
- **R (Killer Instinct).** Natychmiastowe, resetuje timer AA. **Dash distance** (domyślnie 200) przy prędkości 3800 wyznacza czas lotu. Tarcza trwa do 2 s po lądowaniu. Dystans do celu się nie zmienia.

## Pomiary

- **KS1 (2026-12-13).** Q od startu animacji: 0,396 / 0,563 / 0,688 / 0,861 / 0,993 / 1,160 s. Po ewolucji: 0,396 / 0,500 / 0,569 / 0,632 / 0,701 / 0,799 / 0,868 / 0,931 / 1,000 / 1,104 / 1,174 / 1,229 s. Kit używa tych wartości zaokrąglonych do 0,01 s.
- **KS2 (2026-12-13).** Odczyt postępu ewolucji na poziomie 18, patrz wyżej.

## Rozbieżności PBE i wiki

- CD W: PBE 22/20/18/16/14 s, wiki 20/18,5/17/15,5/14 s. Użyto PBE.
- Czas ładowania E: 1,2 s / (1 + bonusowy AS), minimum 0,6 s (pomiar KS3: 1,2 s bez bonusu, 0,8055 s przy 50%). Tooltip PBE liczy 1,2 − 0,4 × całkowity AS i pokazuje złą wartość (0,94 s na poziomie 1). Wzrost AS z poziomu liczony jak bonus (założenie).

## Założenia

- Wszystkie pociski Q trafiają główny cel.
- Do ewolucji liczą się bazowe staty itemów i wzrost z poziomu. Q uwzględnia też AD z Awe (Manamune i Muramana), w tym manę z ładunków Manamune i Manaflow Band. KS4 potwierdza Muramanę, dla Manamune stosujemy tę samą zasadę. Mnożniki (Rabadon) i inne stacki itemów nie są wliczane.
- Brakujące zdrowie przy wybuchu liczone jest po obrażeniach ataku. Wiki podaje, że przed.
- R nie sprawdza, czy cel ma Plasmę. Krótszy windup i szybszy pocisk ataków w czasie E, MS, niewidzialność i Plasma z CC sojuszników nie są modelowane.

## Miniony

- Q: kolejne pociski w tego samego miniona zadają pełne obrażenia, bo redukcja do 25% (`ExtraHitReduction`) dotyczy championów i potworów (wiki). Minion poniżej 35% zdrowia dostaje podwójne obrażenia (`MinionHPThreshold` 0,35 i `MinionDamageMultiplier` 2 w PBE). Próg sprawdzamy przy trafieniu każdego pocisku.
- Limit wybuchu Plasmy na potworach stosujemy do wszystkich nie-championów. Zdrowie miniona w linii jest za małe, żeby go osiągnąć.
