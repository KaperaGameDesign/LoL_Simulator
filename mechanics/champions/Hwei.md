# Hwei

[Dane PBE](../../data/normalized/pbe/champions/Hwei.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Hwei) · [Kit](../../engine/src/combat/kits/Hwei.ts) · [Testy](../../engine/tests/graves-gwen-hwei-irelia.test.ts)

## Rotacje i sterowanie

- Sustained **E → W → Q → R → AA** używa pierwszego zaklęcia z każdej grupy (EQ, WE, QQ). Burst **WE → EQ → QW → R → AA**.
- **Grupy zaklęć.** Akcje to nadal Q, W, E i R. Paleta w Custom pokazuje przy Q, W i E po trzy przyciski w jednej ramce (QQ/QW/QE, WE/WQ/WW, EQ/EW/EE), a krok zapisuje wybór w polu `spell`. W opcjach kroku można zmienić zaklęcie. Zaklęcia jednej grupy mają **wspólny CD i koszt** z rangi slotu. CD biegnie od końca castu zaklęcia. Samo otwarcie księgi nie jest castem. Wash Brush pomijamy.
- **P (Signature of the Visionary).** Trafienie umiejętnością zadającą obrażenia znaczy cel na 4 s. Trafienie **inną** umiejętnością zużywa znak i po 0,85 s zadaje `TotalDamage`. To samo zaklęcie nie zużywa własnego znaku. Cast, który zużył znak, nie nałoży go ponownie na tego samego przeciwnika, także kolejnymi tikami.
- **QQ.** Pocisk z bonusem % max HP (limit na nie-championach). **QW.** Uderza 1 s po caście. **Only enemy hit** (domyślnie tak) lub unieruchomienie daje bonus za brakujące HP do mnożnika `BonusDamageMult`. **QE.** Ścieżka ma 7 segmentów, pierwszy wybucha 0,6 s po caście, kolejne co 0,2 s. Cel dostaje **jedną** eksplozję, tę ze swojego segmentu (dystans / 171). Potem lawa tika co 0,25 s. **Time in the lava** domyślnie pełne 2,5 s.
- **WE (Stirring Lights).** Natychmiastowe, 3 ładunki na 9 s. Ładunek zużywa trafienie atakiem lub umiejętnością **w chwili trafienia**, więc WE rzucone, gdy zaklęcie już leci (Shift+klik w edytorze), wzmacnia to zaklęcie. Ładunki zużywa też każdy tik lawy QE i każdy tik R (HW1). Ładunek zużyty przez umiejętność należy do jej castu: nie nakłada znaku pasywki i go nie zużywa (HW2). Ładunek zużyty atakiem to osobny cast WE, więc QQ → WE → AA wywołuje pasywkę. Każdy ładunek zwraca manę. **WQ** daje MS na czas strefy. **WW** daje tarczę rosnącą do `ShieldAmount` w ok. 1,5 s.
- **EQ** fear, **EW** root po 0,65 + 0,3 s i locie do celu (**Eye to target distance**, domyślnie 200), **EE** obszar po 0,6 s.
- **R.** Pocisk 1400, 12 tików co 0,25 s przez 3 s, potem eksplozja.

## Rozbieżności PBE i wiki

- CD E w PBE: 13 / 12,5 / 12 / 11,5 / 11. Wiki: 12–10. Używamy PBE.
- `HweiWE` ma w PBE `mCastTime` 0,25. Wiki i gra: brak czasu castu. Traktujemy WE jako natychmiastowe.

## Założenia

- Obrażenia WE klasyfikujemy jako proc, bez efektów umiejętności. Przeciw nie-championom trafionym obszarowo 50%.
- Cele nie ruszają się w opóźnionych obszarach. Przyciąganie EE, slow i efekty dla sojuszników pomijamy.

## Miniony

- QW zadaje minionom 50% obrażeń (`MinionDamageMod` 0,5 w `HweiQW`), QE i jego lawa 60% (`MinionDamageRatio` 0,6 w `HweiQE`). Wiki podaje to samo.
- Limity obrażeń QQ i QW od zdrowia celu stosujemy do wszystkich nie-championów. Zdrowie miniona w linii jest za małe, żeby je osiągnąć.
