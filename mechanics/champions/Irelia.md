# Irelia

[Dane PBE](../../data/normalized/pbe/champions/Irelia.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Irelia) · [Kit](../../engine/src/combat/kits/Irelia.ts) · [Testy](../../engine/tests/graves-gwen-hwei-irelia.test.ts)

## Rotacje i sterowanie

- Sustained **E → R → Q → AA**. W jest poza domyślnym priorytetem, bo ładowanie blokuje akcje. Burst **E → E → Q → AA → R → Q → AA → W**.
- **P (Ionian Fervor).** Trafienie umiejętnością daje ładunek za każdego trafionego championa (lub jeden za inne cele). Każdy ładunek to `SingleStackAS` AS. Przy 4 ładunkach ataki i Q zadają dodatkowe obrażenia magiczne on-hit: 10 + 3 za poziom + 20% bonusowego AD. Kalkulacja `OnHitBonus` w PBE ma brakujący składnik, więc liczymy ją z wartości pasywki. Ładunki trwają 6 s, odświeża je atak na championa lub trafienie umiejętnością. W panelu startowym **Ionian Fervor stacks** (0–4, domyślnie 0) ustawia start walki z ładunkami.
- **Unsteady.** Cel ma **jeden** znacznik. E i R nakładają go lub tylko odświeżają 5 s. Jedno Q zużywa znacznik i zostawia 0,2 s CD. Drugie Q czeka już na zwykły CD.
- **Q.** Doskok z prędkością 1400 + MS, lądowanie 100 jednostek za celem. Obrażenia podstawowe z pełnym on-hitem i leczeniem. R na dowolnej randze skraca bazowy CD Q o `CooldownAmount`.
- **W.** **Charge time** (0–1,5 s, domyślnie 1,5). Obrażenia rosną liniowo przez pierwsze 0,75 s, cięcie pada 0,25 s po puszczeniu. CD biegnie od puszczenia. W czasie ładowania Fervor nie wygasa.
- **E.** Dwa użycia. Pierwsze pobiera manę, drugie jest dostępne po 0,25 s i w ciągu 3,5 s. CD biegnie od drugiego użycia (IR1, zmierzone 2026-12-13). Oba są natychmiastowe. Ostrza zbiegają się 0,25 s po dolocie drugiego: obrażenia, stun 0,75 s i Unsteady. Ikona drugiego użycia w danych jest ta sama, edytor pokazuje E1 i E2.
- **R.** Cast 0,4 s, pocisk 2000. Trafienie nakłada Unsteady. **Target walks through the blade wall** (domyślnie nie) dodaje obrażenia ściany i slow 0,5 s później.

## Założenia

- Bez drugiego użycia CD E biegnie od końca okna 3,5 s. Tego nie mierzyliśmy.
- Ostrza E zawsze trafiają cel. Nie ustawiamy ich pozycji.
- Reset Q po zabiciu celu, obrażenia Q przeciw minionom, redukcja obrażeń W i rozbrojenie z R nie są modelowane.
