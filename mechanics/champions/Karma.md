# Karma

[Dane PBE](../../data/normalized/pbe/champions/Karma.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Karma) · [Kit](../../engine/src/combat/kits/Karma.ts) · [Testy](../../engine/tests/karma-kayle-kindred-kaisa.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → W → E → AA**. Burst **R → Q → AA → W → AA**.
- **R (Mantra).** Natychmiastowa, bez kosztu. Wzmacnia następne Q, W lub E rzucone w ciągu 8 s. Gracz klika R, a potem umiejętność. Karma ma jedną rangę R od poziomu 1 i cztery rangi łącznie (1/6/11/16). Edytor rang dopuszcza R 1–4 przez `Kit.freeRanks`. Wzmocnione wersje skalują się z rangą R.
- **P (Gathering Fire).** Każdy champion trafiony obrażeniami umiejętności skraca bieżący CD Mantry o 4 s. Liczy się każda instancja obrażeń osobno: Soulflare daje 8 s na cel (uderzenie i pole), W również 8 s (cast i root).
- **Q (Inner Flame).** Cast 0,25 s, pocisk 1700, zasięg 950, slow 1,5 s. Po Mantrze **Soulflare**: uderzenie dostaje `RQImpactDamage`, a pole wybucha 1,5 s po trafieniu za `RQFieldDamage`. **Target stays in the Soulflare field** (domyślnie tak) wyłącza drugi wybuch.
- **W (Focused Resolve).** Cast 0,25 s, obrażenia od razu. Po 2 s więzi te same obrażenia drugi raz i root. **Tether holds** (domyślnie tak) wyłącza drugie trafienie i root. Po Mantrze **Renewal**: leczenie 17% (+1% za 100 AP) brakującego zdrowia przy caście i drugi raz przy roocie, root dłuższy o `RWBonusRoot`.
- **E (Inspire).** Natychmiastowa tarcza na Karmie na 2,5 s. Po Mantrze **Defiance** dodaje `REBonusShield`.
- **Zaklęcia po Mantrze jako ultimate.** Soulflare, Renewal i Defiance liczą się jako ultimate dla itemów i run. [Axiom Arcanist](https://wiki.leagueoflegends.com/en-us/Axiom_Arcanist) (Notes) wzmacnia wszystkie trzy: Soulflare o 8% (obrażenia obszarowe), Renewal o 12%, tarczę Defiance o 12%. [Malignance](https://wiki.leagueoflegends.com/en-us/Malignance) (Notes) odpala Hatefog z Soulflare i Renewal. Leczenie Renewal jest na Karmie, więc Axiom go nie wzmacnia. Zwykłe Q, W i E nie są ultimate'em.

## Rozbieżności PBE i wiki

- PBE podaje cast E 0,25 s, wiki brak czasu rzucania. Przyjęto wiki.

## Założenia

- CD Mantry startuje przy jej użyciu, nie przy zużyciu wzmocnienia. Potwierdzone w grze (KA1).
- Tarcze na sojusznikach, MS z E i slow pola Soulflare nie są modelowane.
- Axiom Arcanist wzmacnia całe zaklęcie po Mantrze, łącznie z częścią, którą zadałoby zwykłe Q lub W. Wiki nie mówi, czy wzmocnienie obejmuje całość, czy tylko dodatek z Mantry (KA2, do sprawdzenia w grze).
