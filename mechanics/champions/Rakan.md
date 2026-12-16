# Rakan

[Dane PBE](../../data/normalized/pbe/champions/Rakan.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Rakan) · [Kit](../../engine/src/combat/kits/Rakan.ts) · [Testy](../../engine/tests/orianna-rakan-ryze-senna.test.ts)

## Rotacje i sterowanie

- Sustained **W → R → Q → AA** (E tylko ręcznie). Burst **W → R → Q → AA → AA**.
- **P (Fey Feathers).** Tarcza 30–225 wg poziomu + 95% AP na starcie walki, trwa do zbicia.
- **Q (Gleaming Quill).** Cast 0,25 s, pocisk 1850, zasięg 900, obrażenia dla pierwszego trafionego. Trafienie championa albo epickiego potwora leczy Rakana po 3 s.
- **W (Grand Entrance).** Bez czasu castu. Doskok do 650 jednostek, potem podrzucenie na 1 s (promień 275). Czas od castu do obrażeń z pomiaru RA1: 0,472 s w miejscu, 0,701 s z pełnego zasięgu, pomiędzy liniowo. Rakan jest zajęty do podrzucenia.
- **E (Battle Dance).** Tarcza dla sojusznika na 3 s i doskok do niego, bez obrażeń. Drugie użycie w ciągu 5 s jest darmowe i liczy się jako cast (wiki Notes). CD 20–12 s biegnie od pierwszego użycia (PBE trzyma go w wartości `Cooldown`, `Kit.cooldownBase`).
- **R (The Quickness).** Bez czasu castu (pomiar RA1): wróg w zasięgu dotyku dostaje obrażenia od razu. Potem 4 s biegu z +75% MS. Pierwsze dotknięcie każdego wroga: obrażenia i charm 1 / 1,25 / 1,5 s.

## Rozbieżności PBE i wiki

- Czas castu R: PBE 0,25 s, wiki 0,5 s, pomiar RA1: brak castu. Przyjęto pomiar.
- W: dane (prędkość 1700 i 0,35 s po lądowaniu) dają 0,35 s w miejscu i 0,73 s z pełnego zasięgu. Przyjęto pomiar.
- Prędkość doskoku E: PBE `BonusDashSpeed` 1150, wiki 1250 (+80% MS). Przyjęto PBE.

## Założenia

- R nie przesuwa Rakana w modelu. Dotknięcie pada po czasie potrzebnym na dobiegnięcie: (odległość − 280) / (MS × 1,75).
- Sojusznik dla E stoi 400 jednostek od Rakana, a doskok do niego nie zmienia odległości od wroga.
- Nie są modelowane: CD pasywki i jego skracanie trafieniami, wcześniejsze leczenie z Q przez sojusznika, MS z R.
