# Smolder

[Dane PBE](../../data/normalized/pbe/champions/Smolder.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Smolder) · [Kit](../../engine/src/combat/kits/Smolder.ts) · [Karta](../../effects/champions/Smolder.json) · [Testy](../../engine/tests/seraphine-soraka-smolder-swain-syndra.test.ts)

## Rotacje i sterowanie

- Sustained **Q → W → R → E → AA**. Burst **W → Q → E → R → AA → Q**.
- **Dragon Practice stacks** w panelu, domyślnie 0. W walce każde trafienie championa umiejętnością dodaje ładunek (E jeden na cast).
- **Q (Super Scorcher Breath).** Cast trwa jeden windup ataku. Pocisk 1800. Obrażenia fizyczne rosną z szansą na kryt, nakłada on-hity i liczy się jak atak. Ładunki dodają 25% swojej liczby jako obrażenia magiczne (więcej z krytem).
  - **25:** te same obrażenia dla wrogów wokół celu.
  - **125:** pociski za celem. Nie trafiają głównego celu, a inni wrogowie dostali już rozprysk, więc w modelu nic nie dodają.
  - **225:** podpalenie na 3 s, tick co sekundę: łącznie 2,5% maks. HP na 100 bonusowego AD + 0,5% na 100 ładunków, obrażenia nieuchronne. Kolejne podpalenia biegną osobno. Płonący champion poniżej 6,5% HP ginie przy następnych obrażeniach Smoldera.
- **W (Achooo!).** Cast 0,35 s, pocisk 2000, slow 35% na 1,5 s. Na championie wybucha: dodatkowe obrażenia fizyczne + 55% ładunków jako magiczne.
- **E (Flap, Flap, Flap).** 1,25 s lotu, 5 pocisków + 1 na 100 ładunków, każdy 10–30 + 30% AD i 8% ładunków jako magiczne. Pierwszy wylatuje przy rzuceniu, kolejne co 0,25 s (pomiar SM1; przy większej liczbie pocisków odstęp to 1,25 s / liczba). Q, W i R można rzucić w locie, ale przerywają E (pomiar SM3). Sustained czeka z nimi do końca lotu.
- **R (MMOOOMMMM!).** Cast 0,75 s. Mama pojawia się 1 s po starcie castu, 600 jednostek za Smolderem, leci 1700 i leczy go po drodze. Pomiar SM2 potwierdza: cel 550 jednostek za Smolderem dostał po 1,04 s (model 1,03), cel 550 przed nim po 1,64 s (model 1,68). Przełącznik **The target is in the centre** (domyślnie włączony): +50% obrażeń i slow.

## Rozbieżności PBE i wiki

- Windup ataku: PBE 0,25 z 1,567 (15,95%), wiki 16,622%. Przyjęto PBE.
- Bonus E z kryta: formuła PBE ma stały współczynnik 0,75, wiki podaje zakres 8–14% ładunków.

## Założenia

- Przy więcej niż 5 pociskach E odstęp skraca się tak, żeby wszystkie zmieściły się w 1,25 s (pomiar jest tylko dla 5).
- W trakcie E Smolder nie wykonuje ataków podstawowych (założenie; pomiar dotyczył tylko umiejętności).
- Nie są modelowane: life steal umiejętności, zwrot many za zabicie, MS z E.

## Miniony

- R zadaje minionom 50% obrażeń, także w środku ognia (`MinionMod` 0,5 w danych R, wiki tak samo).
- `minionmod` Q i `MinionMod` W mają w PBE wartość 1, więc te umiejętności zadają minionom pełne obrażenia.
