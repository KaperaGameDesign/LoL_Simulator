# Taliyah

[Dane PBE](../../data/normalized/pbe/champions/Taliyah.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Taliyah) · [Kit](../../engine/src/combat/kits/Taliyah.ts) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **E → W → Q → AA** (R tylko ręcznie). Burst **E → W → Q → AA → Q**.
- **Q (Threaded Volley).** Cast 0,25 s, potem 5 kamieni. Pierwszy trafienie w cel zadaje pełne obrażenia, kolejne 40%. Taliyah może się ruszać i rzucać umiejętności, ale nie atakuje do wylotu trzeciego kamienia. **Rocks that hit** przy akcji ustawia liczbę trafień.
  - Cast zostawia **Worked Ground** na 30 s. Kolejne Q na nim to jeden głaz: 180% obrażeń w główny cel, 100% w pozostałe, slow, koszt 10 many, połowa cooldownu (nie mniej niż 0,75 s). Głaz zużywa ziemię, więc Q idą na zmianę: salwa, głaz, salwa.
  - Przełącznik **Use Worked Ground when standing on it** wyłącza głaz (Taliyah stoi poza ziemią).
- **W (Seismic Shove).** Cast 0,25 s, wyrzut 0,55 s po nim, trwa 0,8 s. Sam nie zadaje obrażeń.
- **E (Unraveled Earth).** Cast 0,25 s, obrażenia 0,55 s po nim, kamienie leżą 4 s. Wróg rzucony przez nie W-ką detonuje do 4 kamieni (100 / 75 / 50 / 25% obrażeń), wszystkie naraz 0,05 s po wyrzucie; po rzucie stun 0,75 s. E rzucone pod lecącego wroga (W → E) detonuje 0,1 s po wyrośnięciu te kamienie, które zostały przed nim. **Stones the enemy is thrown through** przy W ustawia liczbę (domyślnie 4).
- **R (Weaver's Wall).** Bez obrażeń: koszt, cooldown i 1 s zajętości.

## Rozbieżności PBE i wiki

- Opóźnienie W: PBE 0,25 s cast + `KnockupDelay` 0,5 s = 0,75 s, wiki 0,792 s, pomiar TA2 0,8 s od początku castu. Przyjęto pomiar.
- Kamienie E: PBE ma `DelayBetweenRows` 0,17 s; pomiar TA2 dał 0,55 s po caście i tę wartość przyjęto niezależnie od dystansu.
- Dane mają szóstą rangę Q (CD 2 s), niedostępną w grze.

## Założenia

- Kamienie Q (pomiar TA1): wylatują 0 / 0,5 / 1,0 / 1,25 / 1,5 s po caście, trafiają 0,05 s później z bliska i 0,35 s później z 1000 jednostek; pomiędzy liniowo.
- W → E: liczba detonowanych kamieni to część z czterech odpowiadająca pozostałej części rzutu (pomiar: 2 kamienie, gdy E wyrosło po 1/3 rzutu).
- Taliyah stoi na swojej Worked Ground. Rock Surfing, jazda po ścianie i bonus przeciw potworom nie są modelowane.
