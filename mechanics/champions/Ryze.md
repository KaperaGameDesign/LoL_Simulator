# Ryze

[Dane PBE](../../data/normalized/pbe/champions/Ryze.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Ryze) · [Kit](../../engine/src/combat/kits/Ryze.ts) · [Testy](../../engine/tests/orianna-rakan-ryze-senna.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → W → AA**. Burst **E → Q → W → Q → E → Q → AA**.
- **P (Arcane Mastery).** +10% maksymalnej many za każde 100 AP, liczone od many bez własnego udziału pasywki. Mana i AP zasilają się nawzajem (Archangel's / Seraph's daje AP z bonusowej many, Deathcap mnoży AP), więc arkusz liczy punkt stały tej pętli: silnik powtarza wszystkie fazy, aż liczby przestaną się zmieniać (tryb `feedback` w [karcie](../../effects/champions/Ryze.json)). Pomiar RY1 na poziomie 1: Void Staff 95 AP / 328 many, Archangel's 77 AP / 969 many, Seraph's 92 / 1420, Seraph's + Deathcap 296 / 1684, Deathcap + Muramana + Seraph's 332 AP / 151 AD / 3063 many. Bonusowa mana z pasywki liczy się do skalowań Q, W, E i do Seraph's.
- **Q (Overload).** Cast 0,25 s, pocisk 1700, zasięg 1000. Na celu z Flux zadaje więcej obrażeń i zużywa Flux: +10% bez rangi R, +40 / 70 / 100% wg rangi R (`OverloadDamageBonus`). Przeskakuje na inne cele z Flux (obrażenia obszarowe). Zużywa Runy.
- **Runy.** Każdy cast W albo E resetuje CD Q i ładuje Runę na 4 s (maks. 2). Licznik jest na osi czasu. MS za dwie Runy nie jest modelowany.
- **W (Rune Prison).** Cast 0,25 s, obrażenia od razu, slow 50% na 1,5 s. Na celu z Flux: root 1,5 s zamiast slowa i zużycie Flux.
- **E (Spell Flux).** Cast 0,25 s, pocisk 4000. Obrażenia dla celu, Flux na 4 s dla celu i pozostałych wrogów w combo.
- **R (Realm Warp).** Tylko koszt, CD i cast (dla efektów „przy rzuceniu"). Pasywnie zwiększa bonus Q.

## Rozbieżności PBE i wiki

- Wiki nie podaje czasu roota z W. Przyjęto `CCDuration` z PBE (1,5 s, jak slow).
- `DamageAmp` w danych Q (40–80) i E (10–50) nie występuje w żadnym opisie. Nie jest używane.

## Założenia

- Gra pokazuje manę zaokrągloną w dół, a AP do najbliższej liczby.

- Kolejność w locie ma znaczenie: przy E → Q → W z daleka W może zużyć Flux (root), zanim doleci Q. Tak samo jak w grze.
- E na celu z Flux nie rozszerza zasięgu rozprzestrzeniania: Flux dostają wszyscy wrogowie w combo.
- R: brak kanału 2 s, teleportu i blokady 0,75 s.
