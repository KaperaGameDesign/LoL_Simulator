# Senna

[Dane PBE](../../data/normalized/pbe/champions/Senna.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Senna) · [Kit](../../engine/src/combat/kits/Senna.ts) · [Karta](../../effects/champions/Senna.json) · [Testy](../../engine/tests/orianna-rakan-ryze-senna.test.ts)

## Rotacje i sterowanie

- Sustained **Q → W → R → AA** (E tylko ręcznie). Burst **AA → Q → W → R → AA**.
- **Mist stacks (souls)** w panelu, domyślnie 0. Każdy ładunek daje 0,75 AD. Każde 20 ładunków: +20 zasięgu ataku i +10% szansy na kryt. Kryt ponad 100% zamienia się w life steal (35%). Obrażenia krytyczne Senny to 80% zwykłych. Wartość początkowa rośnie o 1 po każdym zebraniu duszy z championa. Zmiana statystyk jest natychmiastowa.
- **Atak.** Wiązka bez pocisku: obrażenia wchodzą z końcem windupu. Windup to 31,25% czasu ataku na poziomie 1 i liniowo do 30% mniej na poziomie 18 (21,875%), a bonusowy AS skraca go tylko w 60% (wiki). Pomiar SE2: 0,5 s na poziomie 1 (0,625 AS) i 0,36 s na poziomie 13 (0,739 AS); model daje 0,500 i 0,358. Hak `Kit.attackWindup`.
- **Relic Cannon.** Każdy atak zadaje dodatkowo 20% całkowitego AD jako obrażenia fizyczne on-hit (osobna pozycja w wynikach, gra pokazuje ją w jednej liczbie z atakiem). Relic Cannon korzysta z aktualnego AD. Atak skraca CD Q o 1 s przy trafieniu.
- **Absolution.** Pierwsze trafienie championa atakiem albo umiejętnością zostawia znak na 4 s. Drugie zabiera 1–10% (wg poziomu) obecnego zdrowia jako obrażenia fizyczne. Potem cel jest odporny przez 6 / 5 / 4 s (od poziomu 1 / 6 / 11).
- **Q (Piercing Darkness).** Cast trwa 80% windupu ataku (0,4 s przy bazowym AS na poziomie 1) i nie czeka na timer ataku. Obrażenia fizyczne dla wrogów w linii, slow, on-hity na championach razem z Relic Cannon (pomiar SE1). Dla głównego celu liczy się jak atak dla liczników on-attack: zużywa naładowany Energized albo dodaje 6 ładunków (pomiar gracza; wiki Notes podaje podwójną liczbę). Leczy Sennę.
- **W (Last Embrace).** Cast 0,25 s, pocisk 1200, zasięg 1300. Root 1,25–2,25 s wchodzi 1 s po trafieniu.
- **E (Curse of the Black Mist).** Cast 1 s, bez obrażeń.
- **R (Dawning Shadow).** Cast 1 s, pocisk 20000. Obrażenia tylko dla championów. Tarcza dla Senny: 120 / 160 / 200 + 50% AP + 1,5 za ładunek Mist, 3 s.

## Rozbieżności PBE i wiki

- Windup ataku: PBE ma jedną wartość (`mAttackCastTime` 0,55 z 1,6, czyli 34,4%) i pocisk 8000. Wiki podaje 31,25% malejące z poziomem i atak bez pocisku. Pomiar SE2 potwierdza wiki.
- Wiki Notes: Q nabija Energized podwójnie. Pomiar gracza: 6 ładunków, jak zwykły atak.
- Skracanie CD Q: PBE nazywa wartość `CDReductionOnHit`, streszczenie wiki mówi o on-attack od 26.13. Kit skraca przy trafieniu ataku.

## Założenia

- Windup maleje liniowo między poziomem 1 a 18. Pomiar jest tylko z poziomów 1 i 13.
- Q nie zmienia timera ataku.
- Q zawsze leczy Sennę.
- Nie są modelowane: life steal z obrażeń Absolution i Relic Cannon, MS z ataków, Mist Wraiths, kamuflaż z E.

## Black Cleaver

[Patch 14.16](https://www.leagueoflegends.com/en-ph/news/game-updates/patch-14-16-notes/) explicitly allows two stacks for Senna. Relic Cannon has its own Carve cooldown per target alongside the base AA/Q. The model groups simultaneous Absolution damage with the base hit. Physical Aery can add a fifth stack after Q and AA. The ranged modifier affects movement speed. Check actual stack counts on PBE if they differ from the intended interaction.


## Statikk Shiv i trzy cele (SE3)

Naładowany Shiv nakłada Relic Cannon i Mist na dodatkowe cele. Główny cel dostaje tylko zwykłą aplikację z AA lub Q. Ustaw trzy cele w zasięgu odbić oraz Targets hit = 3 dla Q. Bez Aery i dodatkowych proców fizycznych pierwsze Q zbiera dwie dusze, AA → Q zbiera trzy. Licznik Mist rośnie w logu. Odbicie i bezpośrednie Q w tej samej chwili współdzielą cooldown Relic Cannon dla Carve, ale liczą się osobno dla Mist. Kolejne AA lub W zbiera duszę tylko z trafionego oznaczonego celu. R może trafić wszystkie trzy. Symulacja zakłada skupienie celów, pomija inne on-hity na odbiciach i nie przyznaje dodatkowych refundów CD Q za odbicia.
SE4. Q aktywujące Electrospark skraca własny cooldown o 1 s. AA skraca go o 1 s łącznie z odbiciami. Dla nienaładowanego Q zachowano poprzednie zachowanie bez zwrotu, bo pomiar dotyczył odbić.
