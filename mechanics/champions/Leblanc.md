# LeBlanc

[Dane PBE](../../data/normalized/pbe/champions/Leblanc.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/LeBlanc) · [Kit](../../engine/src/combat/kits/Leblanc.ts) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **E → Q → R → W → AA**. Burst **Q → R → W → E → AA**.
- **Q (Sigil of Malice).** Cast 0,25 s, pocisk 2000. Znak na 3,5 s. Następna umiejętność zadająca obrażenia detonuje znak za `MarkDamage`. Znak Q i znak z Mimic są osobne i detonują się nawzajem (wiki Notes): trafienie najpierw detonuje znaki już leżące na celu, potem zostawia własny. Po Q → R znak z Mimic zostaje na celu dla następnej umiejętności. Przy E → Q drugie trafienie E detonuje znak Q.
- **W (Distortion).** Bez czasu castu, doskok do 600 jednostek z prędkością 1450, obrażenia przy lądowaniu w promieniu 240. Akcja **W return** wraca blinkiem na miejsce rzucenia: dostępna od 0,2 s po lądowaniu przez 4 s. Powrót nie liczy się jako cast.
- **E (Ethereal Chains).** Cast 0,25 s, pocisk 1750, zasięg 950. Po 1,5 s drugie obrażenia i root 1,5 s. Opcja **Tether holds** (domyślnie tak) wyłącza drugą część. Obie części detonują znak Q.
- **R (Mimic).** Powtarza ostatnią użytą w tej walce umiejętność podstawową (Q, jeśli żadnej nie było), bez many, z własnymi obrażeniami z danych R. Opcja **Mimicked ability** wymusza konkretną wersję. Znak z Mimic: Sigil detonuje za `RQ2Damage`, root z Mimic: Chains zadaje `RE2Damage`.

## Rozbieżności PBE i wiki

- Czas castu W: PBE podaje domyślne 0,25 s, wiki „none". Przyjęto brak castu (doskok startuje od razu).

## Założenia

- Doskok W kończy się na celu, jeśli jest w zasięgu 600.
- Nie są modelowane: klon (Mirror Image), zwrot many i CD Q po zabiciu.

## Miniony

- Q zadaje minionom dodatkowe obrażenia: 10 + 8 za każdy poziom powyżej pierwszego, czyli 10–146 (`BonusMinionDamage` w PBE, wiki tak samo). Premię dostaje samo trafienie pieczęci, nie detonacja znaku.
- Skopiowane Q (R) dostaje tę samą premię. Źródłem jest historia zmian na wiki (V13.5). Aktualny opis R i dane R jej nie wymieniają, więc to założenie do sprawdzenia w grze.
