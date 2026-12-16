# Veigar

[Dane PBE](../../data/normalized/pbe/champions/Veigar.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Veigar) · [Kit](../../engine/src/combat/kits/Veigar.ts) · [Karta](../../effects/champions/Veigar.json) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **Q → W → R → AA** (E tylko ręcznie). Burst **E → W → Q → R → AA**.
- **Phenomenal Evil stacks** w panelu: 1 AP za ładunek. W walce każda umiejętność, która trafi championa, dodaje ładunek (także stun z E).
- **Q (Baleful Strike).** Cast 0,25 s, pocisk 2200, trafia dwóch pierwszych wrogów.
- **W (Dark Matter).** Cast 0,25 s, uderza 1,221 s od początku castu. Cooldown 8 s, o 10% krótszy za każde 50 ładunków.
- **E (Event Horizon).** Cast 0,25 s, klatka powstaje 0,5 s później. Przełącznik **The enemy touches the cage (stun)**: stun 1,5–2,5 s w chwili powstania klatki.
- **R (Primordial Burst).** Cast 0,25 s. Obrażenia rosną z brakującym zdrowiem celu, do 200% przy utracie 2/3 HP.

## Rozbieżności PBE i wiki

- Opóźnienie W: PBE `ImpactDelay` 1,2 s, wiki 1,221 s. Przyjęto wiki.
- Wiki nie podaje wzoru na cooldown W; wzięty z PBE (`PStacksPerDarkMatterCDR` 50, `DarkMatterCDRIncrement` 0,1).

## Założenia

- Pocisk R leci około 0,5 s z 650 jednostek (pomiar VG1), czyli 1300; brak tej wartości w danych i na wiki.
- Stun z E pada w chwili powstania klatki (wróg stoi na jej krawędzi).
- Ładunki za zabójstwa nie są naliczane w walce.
