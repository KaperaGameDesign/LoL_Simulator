# Kayle

[Dane PBE](../../data/normalized/pbe/champions/Kayle.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Kayle) · [Kit](../../engine/src/combat/kits/Kayle.ts) · [Karta](../../effects/champions/Kayle.json) · [Testy](../../engine/tests/karma-kayle-kindred-kaisa.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → E → W → AA**. Burst **Q → AA → E → AA → R → AA**.
- **P (Divine Ascent).** Formy zależą od poziomu postaci i się sumują.
  - **Poziom 1, Zealous.** Atak (on-attack) daje ładunek Zeal: 6% AS, maks. 5, trwa 5 s. Przy 5 ładunkach Kayle jest Exalted. **Zeal stacks** w panelu ustawia start walki.
  - **Poziom 6, Arisen.** Zasięg 525 i typ ranged. Arkusz przełącza `ranged` od poziomu 6 (`RANGED_FROM_LEVEL` w `stats.ts`), więc itemy i runy melee/ranged liczą się poprawnie. W zasięgu 175 atak nie ma pocisku.
  - **Poziom 11, Aflame.** Gdy Kayle jest Exalted, każdy atak wypuszcza falę ognia: `PassiveWaveDamage` magicznych, AoE, wspólna instancja castu z atakiem, może trafić krytycznie. Atak dający piąty ładunek już wypuszcza falę. Pocisk fali 2800.
  - **Poziom 16, Transcendent.** Zasięg 625, stałe 5 ładunków Zeal i stały Exalted.
- **Q (Radiant Blast).** Cast równy windupowi ataku. Miecz startuje 0,264 s po rozpoczęciu castu z miejsca, w którym stała Kayle, pocisk 1600. Po obrażeniach nakłada Sundered: −15% pancerza i MR na 4 s.
- **W (Celestial Blessing).** Leczenie na starcie castu. Cast 0,25 s nie zatrzymuje ruchu, ale opóźnia atak.
- **E (Starfire Spellblade).** Pasywnie on-hit `EPassiveTotalDamage`. Aktywacja jest natychmiastowa i **resetuje timer AA**. Następny atak w oknie zadaje dodatkowo procent brakującego zdrowia celu (liczony po obrażeniach ataku), limit 400 na potworach. Przed poziomem 6 ten atak ma zasięg 525.
- **R (Divine Judgment).** Cast 0,5 s, w tym czasie Kayle nie atakuje. Miecze spadają 2,5 s po rozpoczęciu castu. Cast odświeża Zeal.

## Rozbieżności PBE i wiki

- CD Q: PBE 12/11/10/9/8 s, wiki 10/9,5/9/8,5/8 s. CD R: PBE 160/120/80 s, wiki 140/110/80 s. Okno E: PBE 5 s, wiki 6 s. Wszędzie użyto PBE.
- PBE ma w Q `ManaRefundPercent` 0,5, wiki nie opisuje zwrotu many. Nie modelujemy.
- Wiki podaje, że pasywka E zwiększa bazę fali. Formuła PBE fali nie zależy od rangi E, liczymy ją bez tego.

## Założenia

- CD E startuje przy wypuszczeniu wzmocnionego ataku (pomiar KY1). Bez ataku: od wygaśnięcia buffa (założenie).
- Fala i wybuch E od poziomu 11 trafiają tylko atakowany cel. Obrażenia wybuchu na pozostałych celach nie są modelowane.
- MS z Exalted i W, leczenie sojusznika i niewrażliwość z R nie są modelowane.
