# Sylas

[Dane PBE](../../data/normalized/pbe/champions/Sylas.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Sylas) · [Kit](../../engine/src/combat/kits/Sylas.ts) · [Karta](../../effects/champions/Sylas.json) · [Testy](../../engine/tests/sylas.test.ts) · [Zrzuty wiki](../../sources/screenshots/2026-12-21_sylas_kit/)

Kit obejmuje pasywkę, Q, W i E. **R (Hijack) nie ma akcji.**

## Rotacje i sterowanie

- Sustained **E → Q → W → AA**. Burst **E → E → AA → W → AA → Q → AA** (atak z pasywki po każdym zaklęciu) albo **E → E → Q → W → AA → AA → AA**.
- **Pasywka (Petricite Burst).** Każde rzucenie umiejętności daje stack Unshackled na koniec czasu castu. Maksymalnie 3, wszystkie znikają 4 s po ostatnim caście. Atak przy posiadanym stacku zużywa jeden i zadaje **130% AD + 30% AP obrażeń magicznych** celowi oraz **40% AD + 20% AP** pozostałym wrogom wokół Sylasa. Stack daje 125% dodatkowego attack speeda.
- **Q (Chain Lash).** Cast 0,4 s, zasięg 775, 55 many. Łańcuchy trafiają od razu po caście, bez lotu, i zadają 40–120 + 40% AP ze spowolnieniem na 1,5 s. Po 0,6 s wybuch 60–280 + 80% AP. Przełącznik **Target stays in the intersection (explosion)** wyłącza wybuch.
- **W (Kingslayer).** Zasięg 400, doskok i uderzenie 75–215 + 60% AP po 0,15 s. Leczy tylko po trafieniu championa: 20–100 + 30% AP + 5% dodatkowego HP, do dwukrotności przy 40% HP Sylasa lub mniej.
- **E (Abscond / Abduct).** Pierwsze użycie to doskok do 400 jednostek (prędkość 1450), 65 many. Drugie w ciągu 3,5 s, najwcześniej po 0,2 s: cast 0,25 s, łańcuchy 80–280 + 80% AP, stun 0,5 s, doskok do celu i podrzucenie 0,5 s. Drugie użycie jest darmowe. Parametry: długość i kierunek doskoku, **Chains miss**.

## Klasyfikacja trafień

| Trafienie | Typ | Uwagi |
|---|---|---|
| Atak Unshackled w cel | magiczne, basic damage | on-hit raz, life steal, kryt 175% zamiast 200% (📖 Notes) |
| Atak Unshackled w pozostałych | magiczne, obszarowe | bez on-hitów, bez kryta, nie jest obrażeniami zaklęcia |
| Dobicie miniona | true | tylko minion będący celem pobocznym, zostawiony poniżej 25 HP |
| Q łańcuchy i wybuch | magiczne, obszarowe, zaklęcie | łańcuchy spowalniają |
| W | magiczne, zaklęcie | jeden cel |
| E2 | magiczne, zaklęcie | stun, potem airborne |

Spellblade nie jest zamieniany na obrażenia magiczne i trafia tylko w cel ataku (📖 Notes). W modelu działa tak samo jak przy zwykłym ataku.

## Rozbieżności PBE i wiki

- Zasięg Q: dane mają `castRange` 850, wiki 775. Przyjęto wiki.
- Prędkość doskoku E1: wiki 1450. W danych pole pocisku `SylasE` ma 1600, bez opisu. Przyjęto wiki.
- E2: dane mają zasięg 850 i prędkość 1600 przy pocisku typu przyspieszającego. Wiki podaje zasięg 950 od środka i 790 od krawędzi oraz ciąg „2500 − 400 · 1800” bez opisu pól. Model: zasięg 850, stała prędkość łańcucha 1600, doskok do celu 1800.
- W: dane mają `mCastTime` 0,15, wiki „cast time: none”. Model traktuje 0,15 s jako czas od rzucenia do uderzenia.
- Tabela W w danych ma szóstą rangę (250 obrażeń, 100 many, CD 5,25). To dopełnienie tablicy, nie ranga w grze.

## Założenia

- **Kiedy stack.** Na koniec czasu castu (📖 Notes): Q po 0,4 s, E2 po 0,25 s, W i E1 od razu.
- **Krótki czas stacka.** Gdy przy starcie ataku zostało mniej niż 0,5 s, stack trwa jeszcze 1 s (📖 Notes).
- **Attack speed.** Bonus 125% obowiązuje, dopóki Sylas ma stack. Po zużyciu ostatniego stacka attack speed od razu wraca do normalnego (✔ SL3, potwierdzone przez gracza 21.12.2026). Model: wyprowadzenie ataku (windup) biegnie z bonusem, reszta timera ataku z normalnym attack speedem. Na 1. poziomie następny atak startuje około 1,41 s po starcie wzmocnionego, a jego trafienie wypada 1,55 s po trafieniu wzmocnionego, czyli tyle, ile zwykły odstęp. Podział timera na te dwie części jest założeniem.
- **Q.** Łańcuchy nie lecą: trafiają w chwili końca castu, niezależnie od dystansu (✔ SL2, potwierdzone przez gracza 21.12.2026). Pole `missile.speed` 1800 z danych nie jest używane. Wybuch następuje 0,6 s po trafieniu łańcuchów (`DetonationDelay`).
- **W.** Nie resetuje timera ataku (📖 Notes: bug z Hail of Blades wspomina o braku resetu). Leczenie rośnie liniowo od pełnego HP do 40% HP (`MaxExecuteThreshold` 0,4, `MaxHealingPercentAmp` 2). Wiki podaje tylko zakres 0–100%.
- **E.** Cooldown startuje przy E1 i biegnie w tle okna E2 (✔ SL1, potwierdzone przez gracza 21.12.2026). Sylas nie może działać od rzucenia E2 do końca doskoku.
- **Potwory.** Mnożnik 115% pasywki działa tylko na cel oznaczony jako epicki potwór.

## Miniony

- Wybuch Q zadaje minionom 40% (`MinionMod`). Łańcuchy zadają pełne obrażenia.
- W nie leczy po trafieniu miniona.
- Atak Unshackled dobija miniona będącego celem pobocznym, jeśli zostawiłby go poniżej 25 HP (`CheatingThreshold`). W widoku Lane rotacja trafia jednego miniona jako cel główny, więc dobicie tam nie występuje.

## Nie modelowane

- R (Hijack).
- W rzucone w trakcie doskoku E1.
- Geometria Q: wybuch zawsze obejmuje cele trafione łańcuchami, chyba że wyłączono go przełącznikiem.
- Blokada Q podczas lotu łańcuchów E2 jest zastąpiona pełną blokadą akcji do końca doskoku.

## Otwarte pytania

Brak. SL1–SL3 są rozstrzygnięte, wyniki w [CHAMPION_TESTS.md](../../verification/CHAMPION_TESTS.md#wyniki).
