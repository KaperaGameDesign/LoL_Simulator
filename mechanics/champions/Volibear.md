# Volibear

[Dane PBE](../../data/normalized/pbe/champions/Volibear.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Volibear) · [Kit](../../engine/src/combat/kits/Volibear.ts) · [Karta](../../effects/champions/Volibear.json) · [Testy](../../engine/tests/taliyah-udyr-veigar-velkoz-viego-viktor-volibear.test.ts)

## Rotacje i sterowanie

- Sustained **R → E → Q → W → AA**. Burst **E → R → Q → W → AA → W**.
- **The Relentless Storm stacks** w panelu (0–5). Atak lub trafienie umiejętnością daje ładunek na 6 s: 5% AS (+4% na 100 AP) każdy. Przy 5 ładunkach ataki i W dodają **Lightning Claws**: 11–60 + 20% bonusowego AD + 45% AP obrażeń magicznych w cel i do 4 kolejnych wrogów.
- **Q (Thundering Smash).** Cast daje movement speed 12–26%, podwojony w stronę championa (24–52%), do wyprowadzenia ataku albo przez 4 s. Volibear dobiega z nim do celu i wykonuje wzmocniony atak: +25 zasięgu, windup 0,4 s (−0,1 s na 100% bonusowego AS), bonus 10–50 + 160% bonusowego AD (bez kryta), stun 1 s, reset ataku.
- **W (Frenzied Maul).** Cast 0,25 s, efekty on-hit i on-attack, Wound na 8 s. W cel z Wound: ×(1,5 + 0,25 na 100 bonusowego AD) i leczenie 20–80 + 8–20% brakującego HP.
- **E (Sky Splitter).** Bez czasu castu, uderza po 2 s: obrażenia + 11–15% maks. HP celu, slow. Przełącznik **Volibear stands in the strike (shield)**.
- **R (Stormbringer).** Skok 1 s. Przełącznik **The enemy is in the centre (damage)**. Na 12 s: bonusowe HP i +50 zasięgu ataku (W +25).

## Rozbieżności PBE i wiki

- Bonusowe HP z R: formuła PBE to 175 / 350 / 525 + 100% bonusowego AD, wiki podaje samą stałą. Pomiar VO2 potwierdza PBE (1121 → 1296 HP, a przy 120 bonusowego AD 1416).

## Założenia

- Cooldown Q startuje w chwili trafienia wzmocnionym atakiem (pomiar VO1). Windup wg wzoru z wiki: 0,4 s − 0,1 s za każde 100% bonusowego AS.
- MS z Q trwa pełne 4 s, także po ataku (pomiar VO4).
- Wzmocniony atak nie przepada, gdy dobieganie trwa dłużej niż 4 s (kończy się tylko MS).
- **Statikk Shiv („nuclear fusion", pomiar VO3).** Przeskoki Electrospark nakładają on-hit, więc każdy cel, na który przeskoczy iskra, wywołuje własne Lightning Claws, a ten łańcuch bije wszystkich wrogów. Przy trzech kukłach każda dostaje Lightning Claws trzy razy (40 + 81 na poziomie 1), przy jednej bez zmian. Model: przy ataku z naładowanym Shivem i gotowymi Lightning Claws dodatkowy łańcuch z każdego innego celu (do limitu przeskoków Shiva). Obrażenia samego Shiva na pozostałych celach (60) nie są modelowane: silnik zadaje Electrospark tylko celowi głównemu.
- Minimalny windup Q to 0,1 s.
- Nie są modelowane: limit obrażeń E na potworach, wyłączanie wież.

## Miniony

- E: obrażenia na minionie są ograniczone limitem z `MonsterDamageCap` (150 na randze 1). Wiki podaje, że limit dotyczy wszystkich nie-championów. W modelu działa tylko na minionach, potwory zostają bez limitu jak dotąd.
- Leczenie W, o połowę mniejsze na minionach (`MinionAndMonsterMod` 0,5), nie jest modelowane: kit leczy tylko od trafień w championów.
