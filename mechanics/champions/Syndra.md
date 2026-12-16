# Syndra

[Dane PBE](../../data/normalized/pbe/champions/Syndra.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Syndra) · [Kit](../../engine/src/combat/kits/Syndra.ts) · [Karta](../../effects/champions/Syndra.json) · [Testy](../../engine/tests/seraphine-soraka-smolder-swain-syndra.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → W → R → AA**. Burst **Q → E → W → R → AA**.
- **Splinters of Wrath** w panelu (0–120): 40 daje drugi ładunek Q, 60 obrażenia nieuchronne na W, 80 slow na E, 100 egzekucję R poniżej 15% HP, 120 +15% AP (karta).
- **Dark Spheres.** Licznik na osi czasu. Kula leży 6 s. Model zakłada, że każda kula jest dość blisko dla W, E i R.
- **Q (Dark Sphere).** Bez czasu castu, obrażenia po 0,6 s. Kula liczy się od rzucenia (szybkie Q → E daje stun, Q tuż przed R dodaje kulę). Q ma +10 ability haste za rangę R. Z dwoma ładunkami: 1,25 s przerwy między castami.
- **W (Force of Will).** Jedna akcja: chwyt i rzut. Chwycona kula ma od nowa 6 s; bez kuli Syndra chwyta miniona. Obrażenia 0,55 s po kliknięciu, niezależnie od zasięgu (pomiar SY1), slow 25% na 1,5 s. Tylko rzut liczy się jako cast (wiki Notes).
- **E (Scatter the Weak).** Cast 0,25 s. Gdy na ziemi jest kula, wpycha ją we wroga: stun 1,25 s. Przełącznik **Pushes a Dark Sphere into the enemy** wyłącza stun.
- **R (Unleashed Power).** Efekt na początku castu. 3 kule + do 4 z ziemi, każda 80 / 120 / 160 + 20% AP. Wszystkie zostają przy celu na 6 s. Czasy trafień od początku castu (pomiar SY2): 3 kule 0,63 / 0,80 / 1,00 s; 6 kul 0,667 / 0,736 / 0,965 / 1,104 / 1,299 / 1,438 s.

## Rozbieżności PBE i wiki

- Dane mają `Upgrade2MaxAmmo` 3; wiki podaje maksymalnie 2 ładunki Q. Przyjęto 2.

## Założenia

- R z 4 lub 5 kulami bierze pierwsze czasy z pomiaru dla 6 kul; siódma kula trafia o jeden odstęp później (1,58 s). W grze czasy zależą od położenia kul.
- Splinters nie rosną w walce, ich zwrot many nie jest modelowany. Odrzut z E nie zmienia odległości.
