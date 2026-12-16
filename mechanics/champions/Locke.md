# Locke

[Dane PBE](../../data/normalized/pbe/champions/Locke.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Locke) · [Kit](../../engine/src/combat/kits/Locke.ts) · [Karta](../../effects/champions/Locke.json) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → E → W → AA**. Burst **R → E → Q → Q → Q → AA → W → AA → AA** (E bez obrażeń blinka).
- **P (Silver Stake).** On-hit obrażenia magiczne: od `MinOnHitDamage` (5–40 + 10% AP) przy pełnym zdrowiu celu do `MaxOnHitDamage` (10–80 + 20% AP) przy zerowym, liniowo z brakującym zdrowiem.
- **Q (Ritual Nails).** Trzy gwoździe w ciągu 4 s, co najmniej 0,5 s odstępu, tylko pierwszy kosztuje manę. Każdy: cast 0,25 s, pocisk 1650, obrażenia `MissileDamage`, slow (25% na 1 s, przy trzecim ładunku 60% na 2 s) i ładunek Soul Nails (maks. 3, 4 s). Atak podstawowy albo doskok z E wyciąga wszystkie gwoździe: `NailDamage` za gwóźdź, +20% przy dwóch i +40% przy trzech. Niewykorzystane gwoździe skracają CD i zwracają manę: 10–40% wg poziomu za każdy.
- **W (Soul Ignition).** Natychmiastowe, 5 s. AS 40–70% wg poziomu. Koszt 2% obecnego zdrowia na sekundę (liczony co 0,25 s). Na końcu leczenie: wydane zdrowie, obrażenia otrzymane w trakcie do limitu `DamageRestoreAmount` i dodatek `AdditionalHeal` zależny od brakującego zdrowia i czasu trwania. Opcja **Ends after (s)** kończy wcześniej.
- **E (Ashen Pursuit).** Blink do 425 jednostek (trwa 0,25 s wg pomiaru LO2, dane PBE mówią 0,175 s), obrażenia w miejscu lądowania (`OnHitDamage`, promień 100). Opcja **Blink lands next to the target** (domyślnie tak): bez niej blink jest tylko gap closerem i ląduje w zasięgu doskoku. Następna akcja **AA** w ciągu 4 s jest doskokiem do celu w zasięgu ataku + 275: obrażenia `DashDamage` od razu przy celu i do 0,229 s później z maksymalnego zasięgu (pomiar LO2), on-hity na głównym celu (w tym Silver Stake) i wyciągnięcie gwoździ. Typowa kolejność: E → Q → Q → Q → AA. Doskok nie uruchamia on-attack i nie zmienia timera AA.
- **R (Purgatory).** Cast 0,25 s, lot totemu 0,5 s, 0,25 s do wybicia: obrażenia i slow 1,0 s po rozpoczęciu castu. Trafieni championi są oznaczeni na 5 s i giną (egzekucja), gdy mają najwyżej 10 / 11 / 12% maksymalnego zdrowia, +0,5% za każdy ładunek **Sealed Champions** z panelu. Egzekucja odświeża znaki na pozostałych.

## Rozbieżności PBE i wiki

Koszt i CD W zgadzają się z grą i wiki po poprawce normalizacji z 14.12.2026 (60–80 many, 18–14 s): gra czyta bloki `Cooldown` i `manaValues`, a nie starsze `cooldownTime` i `mana`. Pozostałe różnice, przyjęto PBE:

| Co | PBE | Wiki |
|---|---|---|
| E, zasięg blinka | 425 | 375 |
| R, cast | 0,25 s | 0,5 s |
| R, zasięg | 1000 | 950 |

- CD E: dane trzymają go na podzaklęciu `LockeEDashOut` jako 10–8 s wg rangi. W grze CD wynosi 10 s na każdej randze (pomiar LO3), więc kit używa 10 s.
- `AbilityHastePerStack` = 6 w danych R nie występuje w żadnym opisie PBE ani na wiki. Nie jest używane.

## Założenia

- CD Q startuje, gdy Ritual Nails się kończy (trzeci gwóźdź albo koniec 4 s). Wniosek z opisu zwrotu „procent cooldownu za niewykorzystany gwóźdź". Potwierdzone pomiarem LO1.
- Po doskoku E Locke może atakować po 0,361 s (z bliska) do 0,458 s (z maksymalnego zasięgu), pomiar LO2. Doskok czeka na komendę ataku 4 s i nie rusza timera AA (pomiar LO3). To umiejętność rzucana komendą ataku, nie atak: główny cel dostaje obrażenia zaklęcia, pozostałe obszarowe (wiki). CD E biegnie od blinka.
- Dodatek leczenia z W: `AdditionalHeal` × (czas trwania / 5 s) × udział brakującego zdrowia, gdzie udział jest pełny przy zdrowiu równym `MaxHealingThreshold`.
- Nie są modelowane: MS z W, podniesienie totemu (zwrot CD i nowe ładunki Sealed), reset E po zabójstwie.
