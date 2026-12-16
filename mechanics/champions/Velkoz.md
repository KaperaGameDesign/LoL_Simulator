# Vel'Koz

[Dane PBE](../../data/normalized/pbe/champions/Velkoz.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Vel%27Koz) · [Kit](../../engine/src/combat/kits/Velkoz.ts) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **E → W → Q → R → AA**. Burst **E → W → Q → R → AA**.
- **P (Organic Deconstruction).** Każde trafienie umiejętnością dodaje ładunek na 7 s (licznik na osi czasu). Trzeci zadaje 35–205 + 65% AP obrażeń nieuchronnych i oznacza championa jako Researched na 7 s. Ataki odświeżają ładunki i Research.
- **Q (Plasma Fission).** Cast 0,25 s, pocisk 1300, slow. Tylko trafienie bezpośrednie.
- **W (Void Rift).** Dwa ładunki, bez czasu castu, 1,5 s między użyciami. Dwa trafienia (otwarcie i zapadnięcie), każde z ładunkiem pasywki.
- **E (Tectonic Disruption).** Cast 0,25 s, ląduje 0,25–0,55 s później zależnie od odległości, knock-up 0,75 s.
- **R (Life Form Disintegration Ray).** Kanał 2,6 s od 0,25 s po caście. Wg pomiaru VK2 promień uderza 10 razy: 0,042 / 0,576 / 0,847 / 1,111 / 1,375 / 1,646 / 1,910 / 2,181 / 2,444 / 2,708 s od początku castu. Razem zadaje 14/13 obrażeń z opisu (około 108%), rozłożone równo na uderzenia. Ładunek pasywki przy uderzeniu 2., 5. i 8. Cel Researched dostaje obrażenia nieuchronne. **Channel time** skraca kanał.

## Rozbieżności PBE i wiki

- W: PBE ma `spellCastTime` 0,25 s, wiki podaje brak czasu castu i 0,25 s opóźnienia otwarcia. Przyjęto wiki.

## Założenia

- Szczelina W (pomiar VK1 z 525 jednostek): pierwsze trafienie 0,618 s, zapadnięcie 1,583 s od początku castu. Czas pierwszego trafienia skaluje się liniowo z dystansem (jeden punkt pomiaru).
- R: pewna jest suma (570 = 85 pasywki + 485 promienia przy opisie 450) i czasy uderzeń; odczyty obrażeń pojedynczych uderzeń się rozjeżdżały, więc obrażenia są rozłożone równo. To samo przyjęto dla każdej rangi.
- Cooldown R biegnie od początku castu. Promień cały czas trzyma cel.
- Nie są modelowane: rozszczepione pociski Q, zwrot many, odrzut z E.
