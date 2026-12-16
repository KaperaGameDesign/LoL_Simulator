# Viego

[Dane PBE](../../data/normalized/pbe/champions/Viego.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Viego) · [Kit](../../engine/src/combat/kits/Viego.ts) · [Karta](../../effects/champions/Viego.json) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **E → W → Q → R → AA**. Burst **E → W → AA → Q → AA → R → AA**.
- **Q, pasywnie.** Każdy atak zadaje 2–6% aktualnego HP celu (minimum 10–30), z krytem o 70% bonusu kryta więcej. Umiejętności oznaczają cel na 4 s; atak w oznaczony cel uderza drugi raz: 20% AD + 15% AP, z efektami on-hit (czyli jeszcze raz % HP) i leczeniem 150% zadanych obrażeń.
- **Q, aktywnie.** Cast = 140% windupu ataku (0,35 s przy bazowym AS). Obrażenia rosną z szansą na kryt.
- **W (Spectral Maw).** **Charge time** 0–1 s: zasięg 500–900, stun 0,25–1,25 s. Pocisk 1300, doskok 0,3 s, reset ataku.
- **E (Harrowed Path).** Bez czasu castu. Attack speed przez 8 s (Viego zostaje we Mgle).
- **R (Heartbreaker).** 0,5 s. Główny cel: 120% AD (rośnie z krytem) + 12 / 16 / 20% (+5% na 100 bonusowego AD) brakującego HP, z efektami on-hit. R zużywa znak Q (drugi cios), ale sam go nie nakłada.

## Rozbieżności PBE i wiki

- Czas powrotu kamuflażu E: PBE 0,6 s, wiki 1 s (kamuflaż nie jest modelowany).
- Kryt drugiego ciosu: wiki 200% (+30% z Infinity Edge); model używa zwykłych obrażeń krytycznych.

## Założenia

- Pocisk W wylatuje w chwili puszczenia ładowania; doskok nie skraca jego lotu. Niezmierzone: pomiaru VE1 nie da się wykonać wystarczająco dokładnie.
- R zużywa znak Q i wywołuje drugi cios (pomiar VE2).
- Nie są modelowane: Possession, kamuflaż i MS z E, odrzut z R.
