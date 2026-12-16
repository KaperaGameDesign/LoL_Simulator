# Fiora

[Dane PBE](../../data/normalized/pbe/champions/Fiora.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Fiora) · [Kit](../../engine/src/combat/kits/Fiora.ts) · [Karta](../../effects/champions/Fiora.json) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **R → E → Q → AA** (W domyślnie wyłączone). Burst **R → Q → AA → E → AA → AA → Q**.
- **P (Duelist's Dance).** Trafienie Vitala: obrażenia nieuchronne (3% + 0,04% za punkt bonusowego AD) maksymalnego zdrowia celu i leczenie 35–100 wg poziomu. Model trzyma zegar: na starcie walki Vital jest odsłonięty, po trafieniu następny pojawia się po 1,75 s (wiki). Jedno trafienie zużywa jeden Vital. Opcja **Hits a Vital when one is exposed** na AA i Q (domyślnie tak) oraz na W (domyślnie nie) mówi, czy stoisz po właściwej stronie.
- **Q (Lunge).** Bez czasu castu. Doskok do 400 jednostek z prędkością 1100 + 350% bonusowego MS (maks. 1600), pchnięcie na końcu. Obrażenia fizyczne liczone jak atak i zaklęcie jednocześnie, nakłada on-hity, bez on-attack. Trafienie oddaje 50% pełnego CD (`CDRefundPercent`).
- **W (Riposte).** Fiora nie działa przez 0,75 s. Ostrze wylatuje po 0,5 s z prędkością 3200, obrażenia magiczne i slow 2 s. Opcja **Parries an immobilizing effect** zamienia slow na stun 2 s.
- **E (Bladework).** Natychmiastowe, **resetuje timer AA**. Dwa ataki w ciągu 3 s (PBE `BuffDuration`) z bonusowym AS 50–90% i +25 zasięgu. Pierwszy nie może trafić krytycznie i spowalnia na 1 s. Drugi zawsze trafia krytycznie za 160–200% AD (`AttackTwoPercentTAD`), plus bonus do obrażeń krytycznych z itemów.
- **R (Grand Challenge).** Natychmiastowe. Po 0,5 s odsłania cztery Vitale na 8 s. W tym czasie zwykłe Vitale się nie pojawiają. Czwarty trafiony Vital uruchamia leczenie `HealPerSecondCalc` przez 5 s. Po zakończeniu pojedynku następny zwykły Vital po 1,75 s.

## Rozbieżności PBE i wiki

- Czas trwania E: PBE 3 s, wiki 4 s. Przyjęto PBE.
- Czas castu R: PBE podaje domyślne 0,25 s, wiki „none". Przyjęto brak castu.

## Założenia

- CD E zaczyna się po wykorzystaniu obu ataków albo po wygaśnięciu buffa (wiki, notka z V6.4). Potwierdzone pomiarem FI1.
- Zasięg pchnięcia po doskoku 150 jednostek, Q zawsze doskakuje w stronę celu.
- Vital po upływie 13,25 s bez trafienia nie zmienia strony, bo strona jest opcją trafienia.
- Nie są modelowane: MS z Vitala, blokowanie obrażeń przez W, leczenie z R po zabójstwie z mniej niż czterema Vitalami.
