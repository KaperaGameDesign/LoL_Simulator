# Aphelios

[Dane PBE](../../data/normalized/pbe/champions/Aphelios.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Aphelios) · [Kit](../../engine/src/combat/kits/Aphelios.ts) · [Karta](../../effects/champions/Aphelios.json) · [Testy](../../engine/tests/xayah-yone-yunara-ziggs-aphelios.test.ts)

## Rotacje i sterowanie

- Sustained **Q → R → AA** (W tylko ręcznie). Burst **Q → AA → R → AA → W → Q → AA** dla domyślnej kolejności.
- **Kolejność broni** ustawiasz w panelu: pięć list (Main, Off-hand, Next, Fourth, Fifth). Powtórzona broń wypada, brakujące dochodzą w domyślnej kolejności Calibrum, Severum, Gravitum, Infernum, Crescendum.
- **Punkty statystyk** w panelu (AD, AS, lethality, po 6). Jeden punkt na poziom: najpierw AD, potem AS, potem lethality, każdy do ustawionej liczby.
- **Amunicja.** Każda broń ma 50 Moonlight, atak zużywa 1, Q zużywa 10 (i 60 many). Pusta broń idzie na koniec kolejki, następna z kolejki zastępuje ją po 1 s, off-hand zostaje. Q nowej broni jest gotowe po 1,5 s. Każda broń ma własny cooldown Q.
- **W (Phase)** zamienia broń główną z off-hand, cooldown 0,8 s. **E** nie ma akcji. Q działa od poziomu 2.
- **Ataki.** Calibrum +100 zasięgu, Severum leczy, Gravitum spowalnia, Infernum 110% AD i rozprysk na pozostałe cele. Crescendum czeka na powrót ostrza, a każdy chakram uderza osobno w ciągu 0,33 s po ataku.
- **Q.** Calibrum: Moonshot i znak. Severum: Onslaught, 6 ciosów (+2 na 100% bonusowego AS, w dół); pierwszy cios obiema broniami naraz, potem na zmianę od off-hand. Gravitum: Binding Eclipse wymaga aktywnego spowolnienia po oczekiwaniu na cooldown. Model wybiera cele na początku castu. Infernum: fala, potem atak off-hand w każdy trafiony cel. Crescendum: wieżyczka strzela off-hand przez 4 s.
- **Znak Calibrum.** Atak w oznaczony cel idzie z broni off-hand, nie zużywa amunicji i dodaje 15 + 15% bonusowego AD za każdy znak.
- **R (Moonlight Vigil).** Wybuch, 0,3 s później atak bronią główną w każdy trafiony cel z jej efektem (Infernum: więcej obrażeń, Severum: leczenie, Gravitum: root, Calibrum: mocniejszy znak, Crescendum: 5 chakramów).

## Rozbieżności PBE i wiki

- R: cast 0,5 s i pocisk 2050 w PBE, wiki 0,6 s i 1000. Pomiar potwierdza PBE.
- Znormalizowane dane mają tylko opakowania Q. Wartości broni pochodzą z surowego skryptu PBE (progi na poziomach 3, 5, 7, 9, 11, 13) i są stałymi w kicie.

## Pomiary (2026-12-14)

- **AP1.** Poziom 2, AD 57: Moonshot 80, potem atak Severum 71 (AD + 15 za znak). Amunicja Calibrum 40, Severum 50: strzał w znak nie zużywa Moonlight.
- **AP2, casty Q.** Calibrum 0,4 s. Gravitum 0,3 s, obrażenia na końcu castu. Infernum 0,4 s, fala po 0,15 s od początku. Crescendum 0,25 s. PBE podaje 0,35 / 0,25 / 0,4 / 0,25, model bierze pomiar.
- **AP2, Onslaught.** 1,75 s, ciosy po 0,5 / 0,7 / 1,1 / 1,3 / 1,7 s: pary (krótka przerwa, potem dwa razy dłuższa). Model rozkłada liczbę ciosów ze wzoru w tym rytmie między 0,5 a 1,7 s.
- **AP2, wieżyczka.** Strzał co 1,4 s przy 0,79 AS, pierwszy 1,4 s po końcu castu. 3 strzały przy 0,79 AS, 4 przy 1,19, 5 przy 1,29. Model: odstęp 1,106 / AS, okno 4,35 s od końca castu.
- **AP2, R.** Cast 0,5 s, 550 jednostek w 0,236 s (pocisk 2050, wybuch 65 jednostek przed celem), atak 0,3 s po wybuchu. Tak samo dla każdej broni.
- **AP4.** Onslaught z Crescendum off-hand przy 0,96 AS dał 4 chakramy (7 ciosów, zaczyna off-hand). Atak Crescendum: windup 0,139 s (13,3%), pocisk około 3300, chakramy trafiają osobno w ciągu 0,333 s po głównym trafieniu. Z bliska atak co około 0,56 s (ostrze czeka 0,28 s przed powrotem).

- **AP5.** Poziom 2: 6 ciosów przy 0,675 AS, 7 przy 1,103, 8 przy 1,399, zgodnie ze wzorem 6 × (1 + bonusowy AS / 3) obciętym w dół. Pierwszy cios zadaje obrażenia dwa razy (sumy 116 i 155 pasują do 9 i 11 porcji po około 12,9).

## Założenia

- Atak albo Binding Eclipse zlecone, gdy znak lub pocisk Gravitum jeszcze leci, czekają na trafienie.
- Wieżyczka zawsze strzela w główny cel. Onslaught zawsze ma cel w zasięgu.
- Pierwszy cios Onslaught liczę jako dwa trafienia (off-hand i główna), bo tak wychodzi z sum obrażeń w AP5 i z 4 chakramów w AP4. Która broń zadaje to drugie trafienie, nie jest zmierzone.
- Chakramy: z umiejętności trafiających Crescendum (off-hand) i z R, maks. 20, 5 s. Obrażenia chakramów (16% AD, każdy kolejny o 1,5 pkt mniej) z PBE, bez kryta i on-hitów.
- Tarcza z nadleczenia Severum i siła spowolnień nie są modelowane.

## Miniony

- Infernum: minion trafiony rozpryskiem dostaje 23% obrażeń trafienia, od poziomu 9 30% (wiki; w danych PBE nie ma tej wartości). Pozostałe cele poboczne bez zmian: 75%, od poziomu 9 100%.
- Uproszczenie: ten sam udział stosujemy do każdego rozprysku Infernum w kicie, także z umiejętności. Minion jako główny cel dostaje pełne obrażenia.
