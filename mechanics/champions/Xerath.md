# Xerath: mechaniki do zamodelowania (PBE 27.1)

**Dane:** `data/normalized/pbe/champions/Xerath.json`.
**Przeliczone wzory i tooltipy:** `reports/pbe/champions/Xerath.md` (generowane).
**Kit w silniku walki:** `engine/src/combat/kits/Xerath.ts` (Q z ładowaniem, W ze środkiem, E z lotem pocisku, R ze strzałami i rampą).

**Status:** ✔ = z plików gry PBE (ufamy im), 📖 = z wiki (live), ❓ = mechanika do sprawdzenia w Practice Tool.

## Staty i atak

- ✔ Ranged mag, zasób: mana.
- ✔ Windup 20% czasu ataku (0,3 − 0,1, ta sama zasada co u Katariny, potwierdzona w G2).

## Pasywka: Mana Surge

- ✔ Co 16 s następny atak przywraca manę. Przeciwko championom 2× więcej niż przeciwko minionom:
  - minion: 30, potem +3/lvl, od lvl 4 +6/lvl, od 7 +9/lvl, od 11 +12/lvl, od 16 +15/lvl, czyli 30 → 195 od lvl 1 do 18;
  - champion: 2× te wartości.
- ✔ Zabicie jednostki skraca CD pasywki o 3,5 s (`CooldownKillRefund`).
- Tool (karta `effects/champions/Xerath.json`): pierwszy atak, który trafi championa, przywraca manę (wartość dla championa), potem przez 16 s nic; liczy się tylko w trybach z ograniczeniem many. Pasywka jest gotowa na starcie walki, chyba że zaznaczysz „Mana Surge on cooldown at the start”. Zabójstwo championa skraca CD o 3,5 s. Mniejsza wartość na minionach pozostaje poza modelem.

## Q: Arcanopulse (ładowany)

- ✔ 70/110/150/190/230 + 90% AP, magiczne. Koszt 80/90/100/110/120 many (✔ w grze), CD 9/8/7/6/5.
- ✔ Mana schodzi przy naciśnięciu Q, czyli na początku ładowania (test A1).
- ✔ Dla efektów „po użyciu umiejętności” (Spellblade) Q liczy się dwa razy: przy starcie ładowania i przy puszczeniu.
- ✔ Puszczenie Q (`XerathArcanopulse2`): **0,5 s** bez możliwości działania, potem wiązka. 📖 Wiki: 0,528 s.
- 📖 **Ładowanie:** zasięg 700 → 1450, czyli 735 + 107,14 co 0,25 s po losowym opóźnieniu 0–0,25 s. Maksimum po **1,5–1,75 s**. Obrażenia nie zależą od czasu ładowania.
- 📖 Spowolnienie siebie rośnie z czasem ładowania (wiki: do 40%; tooltip PBE: „do 50%”, dane: `StartingSelfSlow`, `RampingSlow`). Nieistotne dla obrażeń.
- ✔ Q można trzymać maksymalnie 4 s (`ChargeTime`; kanał w danych 3 s). Jeśli gracz nie puści, Q nie strzela, idzie na cooldown i zwraca 50% many (`ManaRefundFail`).
- Dla toola: Q na timeline = czas ładowania (wybór użytkownika, min. ~1,5 s dla pełnego zasięgu) + 0,5 s.

## W: Eye of Destruction

- ✔ 50/85/120/155/190 + 65% AP. Środek wybuchu zadaje × 1,667 (`SweetSpotMultiplier`): 50 → 83.
- ✔ Opóźnienie obrażeń 0,5 s (`DamageDelay`). Slow 25%, w środku 60–80%.
- ✔ Koszt 80–120, CD 14/13/12/11/10.

## E: Shocking Orb

- ✔ 70/100/130/160/190 + 45% AP. Zasięg 1125.
- 📖 Stun 0,75 s + 0,15 s co 105 jednostek lotu, maksymalnie 2,25 s od 1050 jednostek (wiki). Silnik liczy liniowo.
- ✔ Koszt 60–80, CD 13/12,5/12/11,5/11.
- Prędkość pocisku: do uzupełnienia z sub-spelli (`XerathMageSpearMissile`).

## R: Rite of the Arcane

- ✔ Kanał do 10 s, koszt 100 many, CD 130/115/100. **4/5/6 strzałów** (`NumberOfShots`).
- ✔ Strzał: 170/220/270 + 45% AP. Pocisk trafia po **0,6 s** (`XerathLocusPulse.travelTime`), minimum **0,6 s** między strzałami (`CDPerShot`). 📖 Wiki (live): 0,627 s i 0,627 s, pierwszy strzał możliwy po 0,5 s.
- 📖 **Arcane Perfection:** każdy strzał, który trafi co najmniej jednego championa, daje stack na czas kanału (max 3/4/5). Każdy stack zwiększa obrażenia kolejnych strzałów o 20/25/30 + 5% AP (`RampDamageCalc`).
  - ✔ Test A3 (lvl 6, R1, 169 AP): 246, 274, 302, 331, czyli +28,45 za każdy wcześniejszy strzał. Silnik daje to samo.
- ✔ Jeśli żaden strzał nie zostanie użyty, zwraca 50% cooldownu (`FailCastRefund`).
- ✔ Strzały (recasty) nie są nowym użyciem umiejętności: Spellblade uzbraja tylko aktywacja R.

## Interakcje w silniku

1. **Ładowanie Q** jako akcja z czasem trwania na timeline (tryb 3).
2. **Mana jako ograniczenie** w trybie DPS (koszty 80–120 przy krótkich CD).
3. **R jako seria** strzałów co ≥ 0,6 s; kolejne strzały mieszczą się w 10 s kanału. Trafienie przynajmniej jednego championa daje jeden stack Arcane Perfection.
