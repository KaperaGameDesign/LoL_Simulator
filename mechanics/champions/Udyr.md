# Udyr

[Dane PBE](../../data/normalized/pbe/champions/Udyr.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Udyr) · [Kit](../../engine/src/combat/kits/Udyr.ts) · [Karta](../../effects/champions/Udyr.json) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **Q → R → AA** (W i E tylko ręcznie; Awaken na pierwszej postawie, która go oferuje). Burst **Q → Q → AA → AA → R → AA → AA**.
- **Rangi.** Cztery umiejętności po 6 rang, żadna nie jest ultem: ranga r od poziomu 2r − 1. R korzysta z basic ability haste.
- **Postawy.** Cast nie ma czasu castu, wzmacnia dwa następne ataki i nakłada 1,5 s cooldownu na pozostałe umiejętności. Zmiana postawy kasuje niewykorzystane ataki poprzedniej.
- **Awaken.** Drugie użycie tej samej umiejętności 0,25–5 s po wejściu w postawę: darmowe, zastępuje efekt zwykłego castu (dwa nowe, mocniejsze ataki), od nowa nakłada 6 s cooldownu tej umiejętności i zużywa Awakened Spirit (50 / 40 / 30 / 20 s wg poziomu, ultimate haste). Po Awaken pozostałe umiejętności mają 0,5 s cooldownu. Przełącznik **Awakened Spirit ready at the start** w panelu (domyślnie włączony).
- **Monk Training.** Po każdym caście dwa ataki w ciągu 4 s mają +30% AS i każdy zwraca 5% cooldownu Awakened Spirit.
- **Q (Wilding Claw).** 4 s: attack speed i obrażenia on-hit. Dwa ataki: +50 zasięgu i % maks. HP celu. Awaken: więcej AS, mocniejsze ataki, a dwa ataki w ciągu 4 s wywołują po 6 uderzeń pioruna co 0,2 s (% maks. HP, magiczne).
- **W (Iron Mantle).** Tarcza na 4 s; dwa ataki mają life steal i leczą. Awaken: druga tarcza, leczenie przez 4 s (tick co 0,25 s), podwojone leczenie z ataków.
- **E (Blazing Stampede).** Atak ogłusza na 0,75 s, raz na cel co 6–4 s. Bez obrażeń. Awaken: +75 zasięgu ataku.
- **R (Wingborne Storm).** Burza wokół Udyra przez 4 s (8 ticków: pierwszy 0,0625 s po caście, kolejne co 0,535 s; zasięg 370); dwa ataki dają puls obrażeń obszarowych. Awaken: kończy burzę wokół Udyra i tworzy drugą, która idzie za wrogiem i dodaje % maks. HP przez 4 s.

## Itemy i runy „na ulta"

Udyr nie ma ulta. Wg Notes na wiki rolę ulta pełnią casty Awakened:

- **Experimental Hexplate (Overdrive)** i **Zeke's Convergence (Frostfire Tempest)**: każdy cast Awakened; zwykłe casty, także R, ich nie włączają.
- **Malignance (Hatefog)**: obrażenia piorunów Awakened Q i burzy Awakened R.
- **Axiom Arcanist**: wzmacnia pioruny Awakened Q (bonus % HP z ataków już nie), burzę Awakened R i tarczę Awakened W.
- Ultimate haste skraca cooldown Awakened Spirit; R korzysta z basic ability haste.
- Cloud Dragon Soul (MS po caście Awakened) nie jest modelowany, bo tool nie modeluje MS z Cloud Soul.
- Pomiar UD5 potwierdza: Hexplate na wszystkich czterech castach Awakened, Malignance tylko na Awakened Q i R, Axiom Arcanist +8% na pioruny Q i burzę R (15 → 16 i 20 → 21–22), bez zmiany trafienia bezpośredniego.
- Zwrot cooldownu z Axiom Arcanist i Axiom Arc (Flux) nie dotyczy Awakened Spirit (wiki: Flux nie liczy go jako ulta; o runie wiki podaje sprzeczne informacje).

## Rozbieżności PBE i wiki

- Koszt many W, E i R: PBE ma stałe 40, wiki i pomiar UD2 dają 40 na poziomie 1 i 23 na poziomie 18. Model: o 1 mniej co poziom. Q kosztuje 20.
- Awakened Q, część z bonusowego AD: PBE 5% na 100 bonusowego AD, wiki 1,5%. Przyjęto PBE.

## Założenia

- Koszt many między poziomem 1 a 18 jest liniowy (pomiar na poziomie około 9–11 dał 29; model daje 32–30).
- Przy kilku celach wszystkie pioruny Awakened Q i tak trafiają atakowany cel.
- Nie są modelowane: movement speed, doskok i odporność na CC z E.

## Miniony

- Awakened Q: każdy piorun zadaje minionowi co najmniej 40–160, zależnie od poziomu (`LightningDamageToMinionsMin` w PBE, wiki tak samo).
- R: tick burzy zadaje minionom 50 / 60 / 70 / 80% obrażeń na poziomach 1 / 6 / 11 / 16 (`DamageToMinions_Scaling`). Uproszczenie: mnożnik obejmuje tylko zwykłe ticki burzy, bez dodatkowych trafień Awakened R.
- Leczenie z W na minionach (`HealOnHitMinionPenalty`) i limity obrażeń na potworach nie są modelowane.
