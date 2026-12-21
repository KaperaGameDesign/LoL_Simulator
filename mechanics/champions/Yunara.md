# Yunara

[Dane PBE](../../data/normalized/pbe/champions/Yunara.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Yunara) · [Kit](../../engine/src/combat/kits/Yunara.ts) · [Karta](../../effects/champions/Yunara.json) · [Testy](../../engine/tests/xayah-yone-yunara-ziggs-aphelios.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → W → AA** (E tylko ręcznie, Q dopiero przy 8 stackach). Burst **R → W → AA → AA → AA → E → AA → AA**.
- Walka zaczyna się od **0 stacków**. Po włączeniu **Start the fight pre-stacked** pole **Unleash stacks at the start** ma domyślnie 8. Atak w championa daje 2 stacki, w inny cel 1, trzymają się 6 s.
- **Vow of the First Lands.** Kryt zadaje dodatkowo 10% (+10% za 100 AP) swoich obrażeń jako magiczne.
- **Q (Cultivation of Spirit).** Pasywnie on-hit magiczny. Aktywacja (8 stacków, bez cooldownu): 5 s bonusowego AS, drugi on-hit, windup krótszy o 40%, ataki rozchodzą się na pozostałe cele za 30% AD, reset ataku.
- **W (Arc of Judgment).** Cast 0,45 s, do 0,225 s przy 100% bonusowego AS. Opcja **Ticks of the bead** dolicza do 4 ticków kuli na końcu drogi (domyślnie 0).
- **E (Kanmei's Steps).** MS na 1,5 s, ×1,5 w stronę championa.
- **R (Transcend One's Self).** 15 s: Q aktywne za darmo, W to **Arc of Ruin** (wiązka od razu), E to **Untouchable Shadow** (doskok z resetem ataku). Obie zamienione umiejętności nie kosztują many.

## Rozbieżności PBE i wiki

- W nie ma tabeli cooldownu w danych PBE. Model bierze 10 s z wiki.
- Arc of Ruin: wiki zalicza obrażenia do ultimate (Malignance, Axiom Arcanist), ale cast nie liczy się jako użycie R (Hexplate, Zeke's). Tak to działa w modelu.

## Pomiary (2026-12-14)

- **YU1.** Stack dochodzi około 0,03 s po obrażeniach ataku. Q zużywa stacki, przy aktywnym Q stacki nie rosną.
- **YU2.** 55 AD, Recurve Bow. Cel główny z Q: 70 + 6. Cel poboczny: 16 + 4 + 1, czyli 30% AD, 30% on-hitu itemu i 30% on-hitów Q (magiczne).

- **Itemy.** Trinity Force (91 AD): cel główny 201 + 6, poboczny 27 + 1, czyli Spellblade nie przechodzi na cele poboczne. Nashor's Tooth (80 AP): cel główny 55 + 65, poboczny 16 + 19, czyli 30% wszystkich on-hitów. Model daje to samo.

## Założenia

- Stacki wygasają wszystkie naraz po 6 s.
- Wejście i wyjście z R: pozostały cooldown W −80%, E gotowe.

## Miniony

- Q: atak rozproszony zadaje 250% obrażeń minionowi poniżej 30% zdrowia (`Calc_Minion_Execute_Amp` i `Calc_Minion_Execute_Threshold` w PBE, wiki tak samo). Uproszczenie: mnożnik obejmuje fizyczną część rozproszenia, bez przenoszonych on-hitów.
- W (Arc of Judgment): trafienie i ticki zadają minionom 50 / 75 / 100% obrażeń na poziomach 1 / 9 / 13 (`Calc_Minion_Damage_Mod`). Tick zabija miniona, któremu zostało najwyżej tyle zdrowia, ile zadałoby sześć kolejnych ticków (`Minion_Execute_Tick_Count` 6). W modelu to osobne trafienie „Arc of Judgment (execute)" z obrażeniami nieuchronnymi równymi pozostałemu zdrowiu.
- Arc of Ruin (W w czasie R) bez zmian.
