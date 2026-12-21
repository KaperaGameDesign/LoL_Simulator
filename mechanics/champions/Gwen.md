# Gwen

[Dane PBE](../../data/normalized/pbe/champions/Gwen.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Gwen) · [Kit](../../engine/src/combat/kits/Gwen.ts) · [Testy](../../engine/tests/graves-gwen-hwei-irelia.test.ts)

## Rotacje i sterowanie

- Sustained **R → E → Q → W → AA**. Burst **E → AA → R → AA → R → AA → Q → R**.
- **P (A Thousand Cuts).** Każdy atak oraz środek Q i igły R zadają `PercentHealth1000Cuts` × max HP celu, z limitem na potworach. Przeciw championom leczy część zadanych obrażeń do `HealCap`.
- **Q.** Atak daje ładunek Snippy (maks. 4, 6 s). W panelu startowym **Snippy stacks** ustawia ładunki na początek walki. Q zużywa je: 2 cięcia plus jedno za ładunek, ostatnie jest mocniejsze. **Hit with the center** (domyślnie tak) zamienia 50% każdego cięcia na true damage i nakłada pasywkę. CD biegnie od końca castu.
- **E.** Natychmiastowe, może nakładać się na inne akcje. CD startuje **na początku aktywacji**. Resetuje timer ataku: następny atak może ruszyć po doskoku. Przez `BuffDuration` daje AS, zasięg i on-hit. Pierwszy atak w tym czasie zwraca `CDRefund` CD. **Dash toward the enemy** steruje kierunkiem.
- **R.** Trzy użycia: 1, 3 i 5 igieł, każda z pasywką. Slow tylko z pierwszej igły na cel. CD startuje **przy pierwszym użyciu**. Kolejne użycie jest dostępne po 1 s i w ciągu 8 s. Mana tylko za pierwsze.
- **W.** Natychmiastowe, daje pancerz i MR na czas mgły.

## Założenia

- Czasy cięć Q z nagrania (GW1, 2026-12-13): pierwsze 0,10 s, ostatnie 0,50 s. Cięcia za ładunki: pierwszy ładunek 0,44 s, kolejne 0,36 / 0,30 / 0,20 s. Wiki podaje 0,13 oraz 0,45 / 0,40 / 0,35 / 0,23 s.
- Kolejne użycia R nie wymagają trafienia przeciwnika po poprzednim. W grze R2 i R3 odblokowuje trafienie atakiem lub umiejętnością.
- Mgła W nie blokuje obrażeń spoza niej i nie podąża za Gwen.

## Miniony

- Q zadaje minionom 80% obrażeń (`MinionMod` 0,8), a minionowi poniżej 20% zdrowia 1100% (`ExecuteThreshold` 0,2 i `ExecuteBonus` 1000 w PBE, wiki tak samo). Próg sprawdzamy raz na cięcie, przed jego obrażeniami.
- P: limit obrażeń dotyczy potworów (wiki), więc minion dostaje pełny 1% zdrowia. Minion poniżej 40% zdrowia dostaje dodatkowo stałą premię z `ExecuteDamage` (8 na poziomie 1; `ExecuteThreshold` 0,4).
- Pasywka nie leczy od trafień w miniony, tak jak dotąd.
