# Kassadin

[Dane PBE](../../data/normalized/pbe/champions/Kassadin.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Kassadin) · [Kit](../../engine/src/combat/kits/Kassadin.ts) · [Karta](../../effects/champions/Kassadin.json) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **R → E → Q → W → AA**. Burst **R → E → Q → W → AA**.
- **P (Void Stone).** 10% mniej obrażeń magicznych. Nie jest modelowane (silnik ma tylko ogólną redukcję obrażeń).
- **Q (Null Sphere).** Cast 0,25 s, pocisk 1400. Tarcza na obrażenia magiczne (1,5 s) pojawia się na początku castu (wiki Notes).
- **W (Nether Blade).** Pasywnie każdy atak zadaje 25 + 10% AP obrażeń magicznych on-hit (proc). Aktywacja jest natychmiastowa i **resetuje timer AA**. Następny atak w ciągu 5 s ma +50 zasięgu, zadaje obrażenia aktywne (`ActiveDamage`, obrażenia zaklęcia) zamiast pasywnych i przywraca 4–6% brakującej many, na championach 20–30%. CD biegnie od aktywacji.
- **E (Force Pulse).** Cast 0,25 s, stożek 600, slow 1 s. Każdy cast Q, W lub R Kassadina skraca bieżący CD o 0,75 s.
- **R (Riftwalk).** Cast 0,25 s, blink do 500 jednostek w stronę celu, obrażenia w promieniu 270. Każdy cast daje ładunek na 15 s (maks. 4): +`BonusDamage` za ładunek, koszt many 40 × 2^ładunki. **Riftwalk stacks at the start** w panelu ustawia ładunki na początek walki.

## Założenia

- Casty innych championów w pobliżu też skracają CD E. Model liczy tylko własne.
- Blink zawsze ląduje około 100 jednostek od celu, jeśli wystarcza zasięgu.
