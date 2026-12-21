# Viktor

[Dane PBE](../../data/normalized/pbe/champions/Viktor.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Viktor) · [Kit](../../engine/src/combat/kits/Viktor.ts) · [Karta](../../effects/champions/Viktor.json) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → R → AA** (W tylko ręcznie). Burst **E → Q → AA → R → AA**.
- **Augmenty** w panelu, cztery przełączniki. W modelu działają dwa: Q (tarcza ×1,6) i E (Aftershock). Augmenty W i R niczego nie zmieniają w liczbach.
- **Q (Siphon Power).** Cast 0,25 s, pocisk 2000. Tarcza 30–130 + 20% AP na 2,5 s. Następny atak w ciągu 4 s to **Discharge**: całość jako obrażenia magiczne (20–120 + 100% AD + 50% AP), bez kryta, bez pocisku.
- **W (Gravity Field).** Bez obrażeń. Przełącznik **The enemy stays in the field (stun)**: stun 1,5 s w 2 s od początku castu.
- **E (Hextech Ray).** Bez czasu castu, nie blokuje innych akcji. Z augmentem ścieżka wybucha 1 s później (20–140 + 80% AP).
- **R (Arcane Storm).** Cast 0,25 s, wybuch, potem 6 uderzeń co sekundę.

## Rozbieżności PBE i wiki

- `BuffDuration` 2,5 s w PBE; wiki: tarcza 2 s, Discharge 4 s. Model: tarcza 2,5 s (PBE), Discharge 4 s (wiki). Pomiar VT2: atak 3 s po Q jest nadal wzmocniony, Q nie resetuje timera ataku.
- W: PBE 6 ładunków co 0,5 s (dane oznaczone jako zastąpione), wiki 5 ładunków co 0,25 s po 0,75 s uzbrajania. Przyjęto wiki; pomiar VT1 potwierdza stun 2,0 s od początku castu.

## Założenia

- Laser E (pomiar VT3): start lasera można postawić do 550 jednostek od Viktora, także na wrogu, i wtedy obrażenia wchodzą od razu (około 0,02 s). Dalej laser biegnie około 500 jednostek w 0,4 s (1250). Model stawia start jak najbliżej wroga.
- Burza R cały czas trzyma cel. Discharge nie resetuje ataku.
- Hex Fragments nie są zdobywane w walce.

## Miniony

- E: wybuch po ulepszeniu (Aftershock) zadaje minionom 50% obrażeń (`AftershockMinionMulti` 0,5 w PBE). Wiki i opisy patchy 26.21 i 26.22 nie mają takiej reguły, a formuła z tym mnożnikiem nie jest pokazana w tooltipie. Przyjęto PBE, niesprawdzone w grze. Sam laser zadaje minionom pełne obrażenia.
