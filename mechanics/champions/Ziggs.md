# Ziggs

[Dane PBE](../../data/normalized/pbe/champions/Ziggs.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Ziggs) · [Kit](../../engine/src/combat/kits/Ziggs.ts) · [Testy](../../engine/tests/xayah-yone-yunara-ziggs-aphelios.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → W → R → AA**. Burst **E → W → Q → R → AA**.
- **Short Fuse.** Gotowy na starcie, potem co 12 s. Każde użycie umiejętności skraca czekanie o 4 / 5 / 6 s (poziomy 1 / 7 / 13).
- **Q (Bouncing Bomb).** Do 850 jednostek leci prosto (1700), dalej odbija się, 0,495 s na odbicie.
- **W (Satchel Charge).** Opcja **Detonate on landing** (domyślnie tak), inaczej wybuch po 4 s.
- **E (Hexplosive Minefield).** Opcja **Mines that hit**, domyślnie **3**: tyle min wybucha, gdy pole spadnie na championa (rozmiar hitboxa). Zakres 1–11. Pierwsza mina zadaje pełne obrażenia, kolejne 40%.
- **R (Mega Inferno Bomb).** Opcja **The enemy is in the centre** (domyślnie tak), poza środkiem 65%.

## Rozbieżności PBE i wiki

- Brak istotnych. Czasy odbić Q w PBE to 0,48–0,495 s, model bierze 0,495 s.

## Założenia

- Pomiar ZI1 (2026-12-14): z 550 jednostek trzy miny trafiają naraz 0,82 s po końcu castu (30 + 12 + 12). Model: lot 1550, wybuch 0,465 s po lądowaniu.
- R ląduje 1,617 s od początku castu do 2700 jednostek (wiki), dalej leci 2250.
- Odrzut i skok z W oraz egzekucja wież nie są modelowane.
