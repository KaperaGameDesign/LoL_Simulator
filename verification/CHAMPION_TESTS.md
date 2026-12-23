# Testy championów

**Akali** · [Analiza ruchu i okien pasywki](../mechanics/champions/Akali.md) oraz [odczyty HUD-u](cases/combat/2026-12-13_akali.json).

[Procedura dodawania kitu i testy wspólne](../docs/CHAMPION_KITS.md). Poniżej są pytania i odczyty specyficzne dla championów.

## Varus · wyniki PBE

[Odczyty VA1 i VA2](cases/combat/2026-12-22_varus.json) · [Testy regresji](../engine/tests/varus.test.ts)

- **VA1** — po trzech AA cel miał 4566/5000 HP. Pełne WQ dało jednocześnie 425 fizycznych, 1147 magicznych i 341 magicznych. Aktyw W uwzględnia obie pozostałe składowe, bo 17% × (434 + 425 + 1147) ≈ 341. Model liczy na wartościach przed zaokrągleniem.
- **VA2** — kolejne cele otrzymały 259 → 220 → 187 przy krótkim Q i 425 → 361 → 307 przy pełnym. Każdy zachowuje 85% obrażeń poprzedniego. Czas przytrzymania krótkiego Q nie był mierzony. Dla dokładnie 0 s symulator nadal przyjmuje bazę 250.
- **[VA3](cases/combat/2026-12-23_varus.json)** — Yun Tal i Bloodmail, poziom 18, shardy AS i skalujące HP. AD rośnie 225 → 241 → 245 → 270. Pasywka pomija własne 20% AS przy przeliczaniu na AD, uwzględnia Flurry. Dodatkowe 180 HP ze sharda daje 4,5 AD z Bloodmail.

## Bard, Azir i Gangplank · wyniki PBE

[Pomiary](cases/combat/2026-12-13_bard_azir_gp.json) i [testy regresji](../engine/tests/bard-azir-gangplank.test.ts).

**Bard** · Swiftmarch zwiększa pierwsze trafienie Q albo Meepa przy aktywnych stackach ruchu. Test porównuje otwarcie walki i następne trafienie bez premii.

**Azir** · Na poziomie 6 przy W3 i 18 AP odtworzono wszystkie 11 obserwacji z żołnierzami. W PBE on-hit wynosi 67%. W zachowuje timer ataku. E przy kolizji daje ładunek W. Bez kolizji pozostaje tarcza.

**Gangplank** · Trzy połączone beczki z Q4 i E2 trafiają raz za 294. Testy obejmują też osobne łańcuchy, przechowywanie Spellblade oraz wielokrotne odświeżanie pasywki. Te dodatkowe przypadki są testami modelu.

## Anivia, Aurora i Camille · wyniki PBE

**AN1 · zmierzone 14.12.2026.** Pierwszy tick obrażeń R Anivii pada w klatce aktywacji, razem z kosztem rzucenia. Potem mana i obrażenia co 0,5 s. Osobny tick przy wyłączeniu wciąż jest założeniem modelu.

**AU1 · potwierdzone.** Ani ręczny, ani automatyczny powrót Q Aurory nie aktywuje Spellblade drugi raz.

**CA1 · potwierdzone.** Pełny cooldown Q Camille startuje przy wykonaniu wzmocnionego ataku Q1. Przy pierwszej randze bez haste po Q2 pod koniec okna z 9 s zostaje około 5,5 s.

## Akali · wyniki PBE i model ruchu

**AK1 · potwierdzone na PBE.** Pełny cooldown R zaczyna się po R2. Przy niewykorzystanym R2 nadal zakładamy start po wygaśnięciu okna.

**AK2 · przybliżenie przyjęte do symulacji.** Screeny z PBE pokazują krótki krok po dalekim Q. Przyjmujemy 25 jednostek od końcówki Q. [Czasy dla różnych pozycji](../mechanics/champions/Akali.md) wylicza silnik.

**AK3 · potwierdzone na PBE.** E2 nie ma dodatkowej blokady. Można je aktywować od razu po animacji E1, jeśli cel jest już oznaczony. Przy dłuższym locie pocisku trzeba zaczekać na trafienie. Okno E2 trwa 3 s od oznaczenia. Blokada 2,5 s dotyczy R2.

## Aatrox i Ahri · wyniki PBE z 13.12.2026

[Oryginalne odczyty](cases/combat/2026-12-13_aatrox_ahri.json) i [testy regresji](../engine/tests/recasts.test.ts).

**AT1 · Q Aatroxa.** Po wygaśnięciu Q1 albo Q2 pozostaje około 2 s. Po Q3 zarówno szybkim, jak i maksymalnie opóźnionym widać 6 s. Pełny timer biegnie podczas okna i restartuje się z każdym użyciem. Punkt odniesienia względem animacji jest założeniem.

**AT2 · W Aatroxa.** Oba trafienia skracają czas odnowienia pasywki. Wartość 2 s na trafienie pochodzi z danych PBE.

**AH1 · W Ahri.** Czasy w ms względem początku animacji z nagrania 144 fps. Zaokrąglenie do najbliższej ms.

| Pozycja | Pojawienie | Start lotu | Hit 1 | Hit 2 | Hit 3 | Odstępy między hitami |
|---|---:|---:|---:|---:|---:|---:|
| Przy celu | 97 | — | 563 | 729 | 764 | 167 / 35 |
| Dalej | 201 | 542 | 701 | 868 | 1007 | 167 / 139 |

Od startu lotu w drugiej próbie do trafień upłynęło 160 / 326 / 465 ms. Nagranie nie rozstrzyga wpływu E ani AA na namierzenie. Dokładne dystanse nie były mierzone.

## Ezreal

**EZ1 · Czy trafione Q liczy się dla Guinsoo jak atak?** Odpowiedź dają dwa liczniki itemu i powtórzenie obrażeń. Sam wzrost AS byłby niejednoznaczny, bo Ezreal dostaje też stack pasywki. Pudło nie dało stacków. Trafienie daje +1 do pasywki i +1 Seething Strike. Przy pełnym Seething Strike Q może nabić Phantom i wywołać Phantom Hit (2 × 30 magicznych).

**EZ2 · Ile obrażeń z Recurve Bow dostaje Q?** Pełne +15. Wystarczyła wartość dodatkowych obrażeń na Q.

[Testy EZ1 i EZ2](../engine/tests/pbe-ezreal.test.ts) używają już grywalnego [kitu](../engine/src/combat/kits/Ezreal.ts). [Odczyty PBE](cases/combat/2026-12-12_ezreal_ez1_ez2.json) potwierdzają wynik. Dokładnego momentu naliczenia stacków względem animacji nie mierzono.

### Wyniki EZ3 i EZ4

**EZ3 · Kiedy W daje stack Rising Spell Force?** Na PBE W daje jeden stack w chwili przyczepienia znaku. Detonacja nie dodaje kolejnego. Przy W → E drugi stack pochodzi z trafienia E.

**EZ4 · Czy natychmiastowe E może wyprzedzić W?** Gracz potwierdził detonację W przez E także z maksymalnego zasięgu W. [Odczyty PBE](cases/combat/2026-12-13_ezreal_ez3_ez4.json) ustalają kolejność, bez dokładnych czasów. [Testy](../engine/tests/pbe-ezreal.test.ts) sprawdzają też pojedynczą detonację, stacki i zwrot many. [Model czasu trafienia](../mechanics/champions/Ezreal.md#ustawienia-i-ograniczenia).

## Archiwalne instrukcje

Dla Katariny i Jinx domyślny manekin miał 1000 HP, 0 armora i 0 MR, o ile w teście nie podano inaczej. [Wyniki](#wyniki) są poniżej.

## Katarina

### K3. Czy sztylet i E są „atakiem” dla efektów przy ataku?

Wiemy: sztylet i E nakładają on-hit w 100% (✔ K1, tooltip E). Nie wiemy, czy liczą się też jako atak, tak jak noże R (✔ K2: on-attack 25%).

- **Ustawienie:** Guinsoo's Rageblade (licznik stacków widać na ikonie buffa), lvl 6+. Poczekaj, aż stacki wygasną.
- **Zrób:**
  1. W, potem wejdź na sztylet (bez ataku). Spójrz na stacki Rageblade.
  2. Poczekaj, aż wygasną. E na manekina (bez sztyletu w pobliżu). Spójrz na stacki.
- **Podaj:** liczbę stacków po każdym kroku.
- **Co to znaczy:** stack po sztylecie albo po E oznacza, że to „atak” dla Rageblade. Wtedy pewnie też dla Krakena i ładunków Energized (opcjonalnie sprawdź Kraken: dwa ataki, potem sztylet; czy wpada obrażenie Krakena?). Brak stacku oznacza tylko on-hit.

### K4. E do sztyletu: jedno trafienie czy dwa?

E do sztyletu zadaje obrażenia E najbliższemu wrogowi i od razu obrażenia sztyletu. Electrocute, Conqueror i Eclipse liczą osobne trafienia.

- **Ustawienie:** Electrocute (3 osobne trafienia w 3 s).
- **Zrób:** Q na manekina (trafienie 1). Poczekaj, aż sztylet spadnie za manekinem (~1 s), i zrób E na sztylet.
- **Podaj:** czy Electrocute wybuchł przy E.
- **Co to znaczy:** wybuch oznacza, że E i sztylet to dwa trafienia (Q + E + sztylet = 3). Bez wybuchu to jedno trafienie albo sztylet nie liczy się do Electrocute; wtedy dorzuć atak i sprawdź, czy wybucha na nim.

### K5. Sztylet a efekty „tylko umiejętności championa”

Sztylet to obrażenia obszarowe z pasywki (wiki: Area damage). Silnik traktuje je jak umiejętność championa. Shojin i Horizon Focus biorą tylko umiejętności championa (✔ Gunblade ich nie odpala), więc pytanie brzmi, czy pasywka się liczy.

- **Ustawienie:** Spear of Shojin (stacki na ikonie) i Liandry's Torment.
- **Zrób:** W (nie zadaje obrażeń), wejdź na sztylet przy manekinie.
- **Podaj:** czy Shojin dostał stack i czy Liandry zaczął palić.
- **Co to znaczy:** Liandry pali, jeśli sztylet to obrażenia z umiejętności. Stack Shojin oznacza, że pasywka liczy się jako umiejętność championa.

### K6. Noże R a liczniki efektów przy ataku (25%)

Noże nakładają on-hit i efekty przy ataku w 25% (✔ K2). Nie wiemy, co 25% znaczy dla liczników: pełny stack czy ułamek.

- **Zrób dwa podejścia, każde z jednym itemem:**
  - **A, Kraken Slayer:** zrób R na manekina (pełne 2,5 s). Policz liczby Krakena w czasie R i zapisz jedną. Dla porównania zapisz Krakena z trzeciego zwykłego ataku.
  - **B, Statikk Shiv:** najpierw zrób kilka ataków, żeby zużyć ładunek startowy. Poczekaj chwilę i zrób R. Policz pioruny Statikk w czasie R.
- **Co to znaczy:**
  - Kraken: każdy nóż jako atak to Kraken co 3. nóż (~5 razy na 15 noży). Wtedy jego liczba pokaże, czy obrażenia są w 25%.
  - Statikk: przy pełnych 6 ładunkach za nóż ładunek wraca co ~17 noży (raz w czasie R albo wcale), przy 25% (1,5 ładunku) prawie nigdy.
  - Nagranie albo seria zrzutów bardzo pomoże.

### K7. Bug z wiki: 25% na innych efektach odpalonych przez nóż

Wiki: modyfikator 25% z R działa też na efekty odpalone tym samym trafieniem: Luden's, Liandry, Blackfire, Alternator, Scorch, Hail of Blades, Scout's Slingshot (bug). Dla AP Katariny to duża różnica.

- **Ustawienie:** Luden's Echo i Liandry's Torment, wysokie HP manekina (np. 5000).
- **Zrób:**
  1. Q na manekina. Zapisz liczbę Luden's i jeden tick Liandry.
  2. Poczekaj na cooldown Luden's (zniknie z ikony). Zrób R. Zapisz pierwszą liczbę Luden's i jeden tick Liandry w czasie R.
- **Co to znaczy:** w czasie R mniej więcej ¼ liczby z Q oznacza, że bug nadal działa. Ta sama liczba oznacza, że już go nie ma.

### K8. Windupy po podniesieniu sztyletu (z I11)

W I11 po podniesieniu sztyletu wyszło kilka windupów po ~24 klatki zamiast 19.

- **Ustawienie:** bez itemów, lvl 3, nagrywanie.
- **Zrób:** 3 razy: atak z miejsca, potem W, wejdź na sztylet, od razu atak. Dla porównania 3 zwykłe ataki z miejsca.
- **Podaj:** nagranie.
- **Co to znaczy:** dłuższy windup po sztylecie oznacza, że podniesienie sztyletu (jego animacja) opóźnia następny atak. Wtedy dopiszę to do kitu.

### K9 (opcjonalny). Kiedy pada 16. nóż fizyczny

Część fizyczna R trafia 16 razy, magiczna 15 (✔ K2b). Do burstu ważne jest, czy ten dodatkowy nóż jest na początku, czy na końcu.

- **Ustawienie:** B. F. Sword (fizyczne liczby są pomarańczowe, magiczne fioletowe), nagrywanie.
- **Zrób:** R na manekina, pełne 2,5 s.
- **Podaj:** nagranie. Szukam liczby fizycznej bez magicznej obok.

### K10. Które efekty obcina modyfikator 25% z R (A52)

K7 potwierdził 25% dla Luden's i Liandry. Pytanie: czy 25% dotyczy każdego efektu, który reaguje na nóż, także run, których wiki nie wymienia (wynik w tabeli: nie).

- **Zrób trzy podejścia, każde z jedną runą:**
  - **A, Electrocute:** zapisz liczbę Electrocute po Q + E + atak. Potem, po cooldownie, zrób R od razu po wejściu w walkę (Electrocute wybuchnie na 3. nożu) i zapisz jego liczbę.
  - **B, Arcane Comet:** zapisz kometę z Q, potem kometę wypuszczoną przez R.
  - **C, Dark Harvest:** zbij manekina poniżej 50% bez R, poczekaj na cooldown, zrób R i zapisz liczbę Dark Harvest. Dla porównania zapisz liczbę z Q przy tym samym HP i soulach.
- **Co to znaczy:** ¼ liczby w czasie R oznacza, że A52 jest dobre. Pełna liczba oznacza, że runa jest wyjątkiem i dopiszę ją do karty.

## Jinx

Panel statów (C) pokazuje AS z dwoma miejscami po przecinku. Przewidywania silnika są dla lvl 1, Q na randze 1 i braku itemów: bazowy AS 0,625. Rev'd up daje +15% za pierwszy stack i +7,5% za każdy kolejny (+30% przy 3 stackach).

### J1. Kiedy wchodzi stack Rev'd up: przy wypuszczeniu czy przy trafieniu?

- **Ustawienie:** lvl 1, Q rank 1, minigun, nagrywanie z widocznym panelem statów, odległość ~500.
- **Zrób:** 4 ataki z miejsca, jeden po drugim (prawy klik i trzymaj cel).
- **Podaj:** nagranie.
- **Co to znaczy:** w nagraniu widać, w której klatce AS w panelu rośnie: przy wylocie pocisku czy przy trafieniu. Od tego zależą odstępy między atakami.
- **Przewidywania (panel):** 0,63 → 0,72 → 0,77 → 0,81.

### J2. Zmiana broni a timer ataku

Wiki: przełączenie nie jest „użyciem umiejętności” (nie uzbraja Spellblade). Nie mówi, czy rusza timer ataku.

- **Ustawienie:** nagrywanie.
- **Zrób:**
  1. Atak minigunem, a zaraz po wylocie pocisku Q i od razu atak rakietą. Powtórz 3 razy.
  2. Q w trakcie zamachu (przed wylotem pocisku). Czy atak zostaje przerwany?
- **Podaj:** nagranie i odpowiedź na pytanie z punktu 2.
- **Co to znaczy:** jeśli rakieta czeka na zwykły timer, przełączenie nic nie zmienia. Jeśli rusza od razu, to reset ataku.

### J3. Stacki Rev'd up przy zmianie broni

Wiki: z Rev'd up korzysta tylko pierwszy atak rakietą po zmianie.

- **Zrób:** 3 ataki minigunem (3 stacki), Q, jeden atak rakietą, od razu Q z powrotem na minigun (w ciągu 2,5 s).
- **Podaj:** AS z panelu w kolejnych chwilach: po 3 stackach, po przełączeniu na rakiety, po pierwszej rakiecie, po powrocie na minigun.
- **Przewidywania:**
  - 3 stacki: 0,81;
  - rakiety: 0,79 (bonus × 0,9);
  - po pierwszej rakiecie: 0,63;
  - po powrocie: 0,81, jeśli stacki przetrwały, 0,63, jeśli zniknęły.

### J4. Get Excited na rakietach (wieża)

✔ 12.12.2026. Przy jednej aktywacji na wieży mnożnik ×1,25 działa także po karze AS rakiet. Próba nie rozstrzyga kumulowania kolejnych stacków.

- **Ustawienie:** Practice Tool, kilka itemów z attack speedem (żeby kara rakiet coś zmieniała), wroga wieża.
- **Zrób:**
  1. Przełącz na rakiety i wystrzel jedną rakietę (w wieżę albo w miniona), żeby Rev'd up przestał działać. Zapisz AS (A).
  2. Zniszcz wieżę rakietami. Get Excited wejdzie, bo zadałeś jej obrażenia w ostatnich 3 s. Od razu zapisz AS (B).
- **Co to znaczy:** B / A = 1,25 oznacza, że pasywka mnoży AS po karze rakiet. Inny wynik podaj z liczbami A i B, przeliczę.

### J5. Zamach i pocisk rakiety

Dane mają osobne czasy castu dla ataków rakietą. Silnik zna dziś tylko zwykły atak (minigun).

- **Ustawienie:** nagrywanie, odległość ~500.
- **Zrób:** 3 ataki rakietą z miejsca (jak przy G2). Dla porównania 3 ataki minigunem.
- **Podaj:** nagranie. Policzę windup i czas lotu.

### J6. Czas castu W a bonusowy AS

Wiki: cast 0,6 → 0,4 s zależnie od bonusowego AS. Dane mają dwie stałe (`JinxLowEndWCastTime` 0,4, `JinxWASpeedCastTimeScalarPerHundrethSecond` 0,08), ale wzoru nie znamy.

- **Ustawienie:** nagrywanie, W z miejsca, cel ~800 jednostek.
- **Zrób:** W przy trzech poziomach bonusowego AS: 0% (bez itemów i stacków), z 3 stackami Rev'd up i z Rev'd up + Recurve Bow lub innym itemem z AS. Zapisz bonusowy AS z panelu (bonus = całość − bazowy).
- **Podaj:** nagrania i bonusowy AS w każdym wariancie.

## Graves, Gwen, Hwei i Irelia

GR1, GR2, GW1, HW1, HW2 i IR1 są zmierzone, wyniki w tabeli niżej.

### GR3 (opcjonalny). Tempo przeładowania Gravesa poza zmierzonymi punktami

- **Cel:** kształt krzywej poniżej 105% i powyżej 150% bonusowego AS. Kit interpoluje liniowo i powyżej 150% trzyma maksimum.
- **Ustawienie:** poziom 1, bez walki. Wystarczy panel statystyk.
- **Zrób:** kup kolejno itemy dające około 25%, 50%, 75%, 175% i 200% bonusowego AS.
- **Podaj:** „Bonus Attack Speed" i „Attacks per second" z dymka dla każdego zestawu.

## Taliyah, Udyr, Veigar, Vel'Koz, Viego, Viktor i Volibear

UD1–UD5, TA1, TA2, VG1, VK1, VK2, VT1–VT3, VE2 i VO1–VO4 są zmierzone, wyniki w tabeli niżej. VE1 (czas pocisku W Viego) pominięto: pomiaru nie da się wykonać wystarczająco dokładnie.

## Fiora, Kassadin, LeBlanc, Lissandra, Malzahar, Locke i Mel

FI1, MZ1, LO1–LO3 i ME1–ME3 są zmierzone, wyniki w tabeli niżej.

### LI1. Szpon E Lissandry

- **Cel:** położenie szponu w czasie. Model: 600 jednostek po 0,56 s od końca castu, koniec drogi (1025) po 1,07 s.
- **Ustawienie:** kukła 600 jednostek dalej, nagranie.
- **Zrób:** E przez kukłę, bez recastu. Osobno E i recast najpóźniej, jak się da.
- **Podaj:** czas od kliknięcia E do obrażeń na kukle i czas, po którym recast przestaje być dostępny.

## Xayah, Yone, Yunara, Ziggs i Aphelios

Wszystkie pytania (AP1–AP5, ZI1, YU1, YU2, YO1, YO2, XA1, XA2) są zmierzone, wyniki w tabeli niżej.

## Karma, Kayle, Kindred i Kai'Sa

KI1, KI2, KS1, KS2, KS3, KA1 i KY1 są zmierzone, wyniki w tabeli niżej.

### KA2. Axiom Arcanist na Soulflare: całe zaklęcie czy tylko dodatek z Mantry?

- **Cel:** wiki podaje, że Axiom Arcanist działa na zaklęcia po Mantrze, ale nie mówi, na jaką część. Kit wzmacnia całość.
- **Ustawienie:** Karma poziom 6, Q ranga 3, R ranga 2, bez itemów. Kukła z 0 MR. Dwie strony run: bez Axiom Arcanist i z nim, reszta taka sama.
- **Zrób:** na każdej stronie R, potem Q w kukłę. Z Axiom dodatkowo samo Q.
- **Podaj:** obrażenia pierwszego uderzenia R–Q (bez wybuchu pola) na obu stronach i obrażenia zwykłego Q z Axiom.
- **Interpretacja:** stosunek 1,08 oznacza całe zaklęcie (model). Mniejszy, równy 1 + 0,08 × udział `RQImpactDamage` w uderzeniu, oznacza sam dodatek. 1,12 oznacza, że Soulflare nie jest tu obrażeniami obszarowymi. Zwykłe Q powinno być bez zmian.

## Sylas

Kit z 21.12.2026 opiera się na danych PBE i wiki, bez pomiarów. [Opis i założenia](../mechanics/champions/Sylas.md).

SL1–SL3 są rozstrzygnięte, wyniki w tabeli niżej.

## Soraka

### SO1. Axiom Arcanist na Wish: 12% czy 8%?

- **Cel:** Axiom Arcanist daje 12% do ulta i 8% do obrażeń obszarowych. Wish leczy całą drużynę, a karta runy liczy leczenie zawsze jako 12%.
- **Ustawienie:** Soraka poziom 6, R ranga 1, bez itemów, sojusznik (bot) z ubytkiem zdrowia powyżej 40% maks. HP. Dwie strony run: bez Axiom Arcanist i z nim, reszta taka sama, bez Revitalize.
- **Zrób:** na każdej stronie jedno R.
- **Podaj:** leczenie sojusznika i leczenie Soraki z Wish na obu stronach.
- **Interpretacja:** stosunek 1,12 na sojuszniku oznacza model. 1,08 oznacza stawkę obszarową. Leczenie samej Soraki powinno być bez zmian.

## Wyniki

| Test | Data | Wynik | Co zmienione |
|---|---|---|---|
| SL1 | 2026-12-21 | Cooldown E Sylasa startuje po pierwszym użyciu (Abscond). Potwierdzenie gracza, bez odczytu czasów | Model potwierdzony |
| SL3 | 2026-12-21 | Po zużyciu ostatniego stacka pasywki attack speed Sylasa od razu wraca do normalnego. Potwierdzenie gracza, bez odczytu czasów | Reszta timera ataku po zużyciu ostatniego stacka biegnie z normalnym attack speedem (było: cały timer z bonusem 125%). Na 1. poziomie następny atak startuje 1,41 s po starcie wzmocnionego (było 0,69 s) |
| SL2 | 2026-12-21 | Łańcuchy Q Sylasa nie lecą: pojawiają się po zakończeniu czasu castu. Potwierdzenie gracza, bez odczytu czasów | Trafienie Q w chwili końca castu (było: cast + dystans / 1800). Opóźnienie wybuchu 0,6 s nadal z danych |
| XA1 | 2026-12-14 | 525 jednostek, AS 0,676: sztylety Q 0,35 s i 0,6 s po końcu castu; pióra E naraz 0,368 s po użyciu | Sztylety wylatują 0,2 s i 0,45 s po caście (było 0,084 i 0,334); E potwierdzone |
| XA2 | 2026-12-14 | AS 1,367: cast Q około 0,174 s | Model potwierdzony (wzór PBE) |
| YO1 | 2026-12-14 | Cooldown E startuje po zakończeniu E (recast albo koniec czasu) | Cooldown od końca formy ducha (było: od pierwszego użycia) |
| YO2 | 2026-12-14 | AS 0,657: cast Q 0,35 s, W 0,49 s. 115% bonusowego AS: cast Q 0,18 s, W 0,264 s, CD Q 1,33 s, W 6 s | Model potwierdzony (wzory PBE) |
| AP5 | 2026-12-14 | Poziom 2: 6 / 7 / 8 ciosów Onslaught przy 0,675 / 1,103 / 1,399 AS; pierwszy cios zadaje obrażenia dwa razy (sumy 116 i 155) | Liczba ciosów obcinana w dół, pierwszy cios obiema broniami naraz |
| YU2 (itemy) | 2026-12-14 | Trinity Force: główny 201 + 6, poboczny 27 + 1. Nashor's: główny 55 + 65, poboczny 16 + 19 | Model potwierdzony: Spellblade tylko na głównym celu, on-hity w 30% na pobocznych |
| ZI1 | 2026-12-14 | E z 550 jednostek: trzy trafienia naraz (30 + 12 + 12) 0,82 s po końcu castu | Wybuch 0,465 s po lądowaniu (było 0,5); trzy miny potwierdzone |
| YU1 | 2026-12-14 | Stack około 0,03 s po obrażeniach ataku; Q zużywa stacki i blokuje ich przyrost | Stack przy trafieniu (było: przy starcie ataku) |
| YU2 | 2026-12-14 | 55 AD, Recurve Bow, Q aktywne: cel główny 70 + 6, poboczny 16 + 4 + 1 | Cele poboczne dostają on-hity itemów i Q w 30% (było: samo 30% AD) |
| AP1 | 2026-12-14 | Poziom 2, AD 57: Moonshot 80, atak Severum w znak 71. Amunicja Calibrum 40, Severum 50 | Model potwierdzony: strzał z off-hand, bez amunicji, +15 za znak |
| AP2 | 2026-12-14 | Casty Q: Calibrum 0,4, Gravitum 0,3, Infernum 0,4 (fala po 0,15), Crescendum 0,25. Onslaught: ciosy po 0,5 / 0,7 / 1,1 / 1,3 / 1,7 s. Wieżyczka: strzał co 1,4 s przy 0,79 AS; 3 / 4 / 5 strzałów przy 0,79 / 1,19 / 1,29 AS. R: cast 0,5 s, 550 jednostek w 0,236 s, atak 0,3 s później | Casty Calibrum i Gravitum, czas fali Infernum, rytm Onslaught, wieżyczka co 1,106 / AS przez 4,35 s, wybuch R 65 jednostek przed celem |
| AP4 | 2026-12-14 | 4 chakramy po Onslaught przy 0,96 AS. Atak Crescendum: windup 0,139 s, trafienie 0,167 s po wyrzuceniu z max zasięgu, chakramy osobno w 0,333 s; z bliska atak co 0,56 s | Onslaught zaokrągla liczbę ciosów (było: w dół), chakramy jako osobne trafienia, windup 13,3%, pocisk 3300, ostrze czeka 0,28 s |
| VE2 | 2026-12-14 | R zużywa znak Q: są dodatkowe obrażenia | Model potwierdzony |
| VO3 | 2026-12-14 | Poziom 1, Statikk Shiv, 5 ładunków. Jedna kukła: 110 fiz. + 100 mag. Trzy kukły: atakowana 210, pozostałe po 100, potem przeskoki do 291 / 181 / 181 (każda +81) | Każdy cel, na który przeskoczy iskra Shiva, wywołuje własne Lightning Claws na wszystkich celach (było: brak interakcji) |
| VO1 | 2026-12-14 | Windup wg wzoru z wiki; cooldown Q startuje po ciosie | Cooldown od trafienia (było: od castu) |
| VO4 | 2026-12-14 | MS z Q zostaje po ataku | MS trwa pełne 4 s (było: do ataku) |
| VO2 | 2026-12-14 | Poziom 6: 1121 HP, po R 1296; przy 120 bonusowego AD 1416 | Model potwierdzony (PBE: +100% bonusowego AD) |
| VT1 | 2026-12-14 | Stun W 2,0 s od początku castu | Model potwierdzony |
| VT2 | 2026-12-14 | Atak 3 s po Q jest nadal wzmocniony; Q nie resetuje timera ataku | Model potwierdzony (Discharge 4 s, bez resetu) |
| VT3 | 2026-12-14 | Laser pokonuje około 500 jednostek w około 0,4 s; start lasera można postawić na wrogu do około 500 jednostek od Viktora i wtedy obrażenia wchodzą po około 0,02 s | Trafienie 0,02 s po caście do 550 jednostek, dalej (dystans − 550) / 1250 (było: dolot 1500, potem 1050) |
| VG1 | 2026-12-14 | R z maks. zasięgu: około 0,5 s od końca castu do obrażeń | Prędkość pocisku 1300 (było 1400) |
| VK1 | 2026-12-14 | W z 525 jednostek: pierwsze trafienie 0,618 s, drugie 1,583 s od początku castu | Pierwsze trafienie 0,25 s + dystans / 1427 (było / 1700), zapadnięcie 1,583 s (było 1,65 s) |
| VK2 | 2026-12-14 | R ranga 1, poziom 6, kukła: 10 uderzeń 0,042–2,708 s od castu; liczby 34 lub 69, od 2,181 s true (85 z pasywki, potem 34); Total 570 | 14 porcji po 1/13 obrażeń z opisu w 10 uderzeniach o zmierzonych czasach, ładunek pasywki co trzecie uderzenie (było: 10 ticków po 1/10, ładunek co 0,7 s) |
| TA1 | 2026-12-14 | Q z maks. zasięgu: obrażenia 0,6 / 1,1 / 1,6 / 1,85 / 2,1 s od początku castu; tuż przy celu około 0,05 s po caście | Kamień trafia 0,05 s + dystans / 3333 po wylocie (było: dystans / 2700) |
| TA2 | 2026-12-14 | E: cast 0,25 s, obrażenia 0,55 s po nim. W: cast 0,25 s, wyrzut 0,55 s po nim, kamienie E 0,05 s później wszystkie naraz, stun 1,35 s po caście W. W → E: obrażenia E 0,8 s od startu E, 0,1 s później dwa kamienie | E trafia 0,55 s po caście (było: rzędami co 0,17 s); wyrzut 0,8 s od startu W, trwa 0,8 s; kamienie naraz (było: równo przez 1 s); W → E detonuje kamienie przed lecącym celem |
| UD1 | 2026-12-14 | Awaken zastępuje efekt zwykłego castu: dwa ataki z większym bonusem i piorunami. Po Awaken Q ma 6 s cooldownu, pasywka 50 s (poziom 1) | Awaken od nowa startuje cooldown umiejętności (było: liczony od pierwszego castu) |
| UD3 | 2026-12-14 | Burza R, zwykła i Awakened: pierwszy tick 0,0625 s po aktywacji, kolejne co 0,5347 s | Ticki w chwilach 0,0625 + k × 0,5347 s (8 ticków); było co 0,5 s od 0,5 s |
| UD4 | 2026-12-14 | Pioruny Awakened Q: pierwszy przy trafieniu, kolejne co 0,2 s | Model potwierdzony |
| UD5 | 2026-12-14 | Malignance tylko na Awakened Q i R; Hexplate na wszystkich czterech Awakened. Axiom Arcanist, poziom 1, kukła 1000 HP: trafienie 118 bez zmian, piorun 15 → 16, tick Awakened R 20 → 21–22 | Model potwierdzony (+8% obszarowe na pioruny i burzę) |
| UD2 | 2026-12-14 | Koszt W: 40 na poziomie 1, 23 na poziomie 18, 29 w okolicy poziomu 9–11 | Koszt W, E, R: 40 − (poziom − 1); było stałe 40 z PBE |
| SR1 | 2026-12-14 | Notes Seraphine względem startu ataku. 2 Notes: 0,597 s, atak 0,625 s, 0,660 s. 4 Notes: 0,597 s, atak 0,632 s, 0,667 / 0,729 / 0,764 s | Notes liczone względem trafienia ataku: −0,031, +0,035, +0,097, +0,132 s |
| SR2 | 2026-12-14 | Echo daje dodatkową Note. Q z echem: cast 0,25 s, drugi cast startuje 0,299 s po pierwszym, obrażenia 0,451 s po końcu każdego castu, odstęp trafień 0,299 s | Odstęp echa 0,299 s (było 0,297). Note z echa potwierdzona |
| SO1 | 2026-12-14 | Tabela wiki: 0,25 s + 0,05 s za każde 50 jednostek powyżej 50, maksymalnie 1 s na 800 | Czas lądowania Q liczony liniowo z tej tabeli (0,001 s na jednostkę) |
| SM1 | 2026-12-14 | E Smoldera: pierwszy pocisk przy rzuceniu, kolejne co 0,25 s | Pociski E w chwilach 0 / 0,25 / 0,5 / 0,75 / 1,0 s plus lot |
| SM2 | 2026-12-14 | R Smoldera: cel 550 jednostek za nim trafiony po 1,04 s, cel 550 przed nim po 1,638 s; cast 0,75 s | Bez zmian: model daje 1,03 i 1,68 s (odległości ±50) |
| SM3 | 2026-12-14 | Q, W i R można rzucić podczas E Smoldera, ale przerywają E | E nie blokuje umiejętności; Q, W i R kończą lot. Sustained czeka do końca lotu |
| SW1 | 2026-12-14 | W Swaina: obrażenia 1,5 s od początku castu | Model potwierdzony |
| SW2 | 2026-12-14 | E Swaina od początku castu do obrażeń: 0,868 s na około 850, 0,958 s na 525, 1,104 s na 235 | Czas E interpolowany liniowo między tymi punktami |
| SW3 | 2026-12-14 | Bolty Q Swaina: 725 → 1; około 700 → zwykle 2; 550 → 2; 525 → 2, rzadko 3; 235 → 4, rzadko 3. Zależy od pozycji myszki | Progi: 1 powyżej 710, 2 do 710, 3 do 500, 4 do 330, 5 do 190 |
| SY1 | 2026-12-14 | W Syndry: 0,55 s od kliknięcia do obrażeń, niezależnie od zasięgu | Trafienie 0,55 s po kliknięciu (było 0,5) |
| SY2 | 2026-12-14 | R Syndry od początku animacji (cast 0,25 s): 3 kule 0,63 / 0,80 / 1,00 s; 6 kul 0,667 / 0,736 / 0,965 / 1,104 / 1,299 / 1,438 s | Czasy kul z pomiaru; 4 i 5 kul biorą pierwsze czasy z serii dla 6 |
| SE1 | 2026-12-14 | Q Senny dostaje obrażenia Relic Cannon (jedna liczba razem z Q, tak samo przy ataku). Q daje 6 ładunków Energized, nie podwójnie | Model potwierdzony. Q liczy się jak atak dla liczników on-attack |
| SE2 | 2026-12-14 | Senna poziom 1 (0,625 AS): 0,5 s od startu animacji do obrażeń, 1,1 s do następnej animacji. Poziom 13 (0,739 AS): 0,36 s i około 1,01 s | Windup 31,25% malejący liniowo o 30% do poziomu 18 (wiki), atak bez pocisku. Model: 0,500 i 0,358 s |
| SE3 | 2026-12-15 | BC + naładowany Shiv, trzy cele w linii. Q zbiera dusze z 2 i 3, Carve 2/2/2. AA oznacza wszystkich, Carve 2/1/1. AA → Q zbiera 3 dusze, Carve 4/3/3. | Test SE3 w orianna-rakan-ryze-senna.test.ts |
| SE4 | 2026-12-15 | Z Shivem Q i AA skracają CD Q po 1 s mimo odbić na trzy cele. | Test SE4. Dla Q przyjęto aktywację Electrospark. |
| OR1 | 2026-12-14 | E na siebie z piłką na wrogu zadaje mu obrażenia | Model potwierdzony. Dodany przełącznik przy akcji E, który wyłącza te obrażenia |
| RA1 | 2026-12-14 | W Rakana od startu do podrzutu: 0,472 s w miejscu, 0,701 s z maksymalnego zasięgu. R: obrażenia w tej samej klatce co cast, jeśli wróg jest blisko | W liczone z pomiaru (liniowo między punktami), R bez czasu castu |
| RY1 | 2026-12-14 | Deathcap + Muramana + Seraph's po stabilizacji: 332 AP, 151 AD, 3063 many | Bez zmian: tool daje 331,84 AP, 151,26 AD i 3063,24 many. Test dopisany |
| RY1 | 2026-12-14 | Ryze poziom 1 (0 AP, 300 many). Void Staff: 95 AP, 328 many (pierwszy odczyt 326 był pomyłką). Archangel's: 70 → 76 → 77 AP, 900 → 968 → 969 many. Seraph's: 92 AP, 1399 → 1419 → 1420 many. Seraph's + Deathcap: 289 → 296 AP, 1420 → 1675 → 1684 many | Pasywka dodana: mana × (1 + AP/1000), pętla z AP z many liczona do punktu stałego (tryb `feedback`). Wszystkie odczyty zgadzają się co do jednostki |
| KI2 | 2026-12-14 | Q Kindred z 500 jednostek, skok w bok przy stałej odległości: strzała pojawia się 0,368 s po starcie animacji, leci 0,368 s, skok trwa 0,42–0,43 s | Bez zmian. Decyzja gracza: zostają dane PBE (wylot po 0,25 s, pocisk 1600), bo początek animacji i pocisku trudno odczytać z nagrania. Czas skoku z modelu (0,41 s) zgodny |
| LO3 | 2026-12-14 | E Locke'a: doskok czeka 4 s, CD 10 s na każdej randze, doskok to umiejętność rzucana komendą ataku, nie atak i nie rusza timera AA | Bez zmian w liczbach, założenia potwierdzone. Obrażenia doskoku dla celów pobocznych oznaczone jako obszarowe (wiki) |
| LO1 | 2026-12-14 | CD Q Locke'a zaczyna się od końca umiejętności | Bez zmian, model potwierdzony |
| LO2 | 2026-12-14 | Locke poziom 3, AS 0,718. Blink E trwa 0,25 s. Doskok przy celu: obrażenia w klatce startu, koniec animacji po 0,361 s, obrażenia AA po 0,569 s. Z maksymalnego zasięgu: obrażenia po 0,229 s, koniec animacji po 0,458 s, obrażenia AA po 0,667 s | Blink 0,25 s (dane PBE: 0,175 s). Doskok: obrażenia po 0–0,229 s i blokada 0,361–0,458 s, liniowo z odległością ponad zasięg ataku. Atak rusza od razu po blokadzie |
| ME1 | 2026-12-14 | Q Mel: cast 0,35 s, potem Mel może działać. Trafienia od pierwszego, ranga 1: 0 / 0,097 / 0,167 / 0,299 / 0,438 / 0,569 s. Ranga 5: 0 / 0,069 / 0,132 / 0,201 / 0,264 / 0,299 / 0,403 / 0,465 / 0,500 s (9 odczytanych z 10) | Kit używa zmierzonych czasów dla rang 1 i 5 (siódme trafienie rangi 5 interpolowane na 0,351 s). Rangi 2–4 równo rozłożone |
| ME2 | 2026-12-14 | Pociski pasywki Mel: przy 9 ładunkach pierwszy 0,09 s po wypuszczeniu ataku, ostatni 0,333 s później. Przy 3 ładunkach całość w około 0,31 s | Pociski rozłożone na 0,32 s niezależnie od liczby (wcześniej co 0,03 s) |
| ME3 | 2026-12-14 | E Mel: kula przechodząca przez cel daje 4 ticki pola w około 0,47 s. Kula zatrzymana na celu (maks. zasięg): 9 ticków w 1,2 s, pierwszy przed głównym trafieniem | Domyślne 0,5 s w polu potwierdzone. Opis opcji podaje 1,2 s dla kuli zatrzymanej na celu |
| FI1 | 2026-12-14 | CD E Fiory biegnie od drugiego ataku | Bez zmian, model potwierdzony |
| MZ1 | 2026-12-14 | Malzahar 650 od kukły, W z jednym ładunkiem. Voidlingi pojawiają się 0,57 i 1,07 s po caście. Pierwszy: ataki 1,07 / 1,59 / 3,06 / 4,56 / 6,03 / 7,54 s po pojawieniu się (6 ataków). Drugi (obchodził kukłę): 2,03 / 3,53 / 5,00 / 6,51 s (4 ataki) | Pojawienie 0,57 s + 0,5 s na kolejnego. Pierwszy atak 1,07 s po pojawieniu, pierwszy Voidling drugi atak po 0,52 s, potem co 1 / AS z wiki (1,50 s na poziomie 1, potwierdzone). Kolejne Voidlingi bez szybkiego drugiego ataku i bez obchodzenia celu |
| KS3 | 2026-12-14 | E Kai'Sy: poziom 1 bez itemów (AS 0,644) 1,2 s, tooltip 0,94 s. Z 50% AS (0,966) 0,8055 s, tooltip 0,81 s | Czas ładowania 1,2 s / (1 + bonusowy AS), minimum 0,6 s. Formuła z tooltipa PBE odrzucona |
| KY1 | 2026-12-14 | CD E Kayle startuje dopiero przy wzmocnionym ataku | Kit startuje CD przy wypuszczeniu wzmocnionego ataku. Bez ataku od wygaśnięcia buffa (założenie) |
| KA1 | 2026-12-14 | CD Mantry startuje od razu po użyciu R | Bez zmian, model potwierdzony |
| AN1 | 2026-12-14 | R Anivii: obrażenia i mana w klatce aktywacji, potem oba co 0,5 s | Rata many co 0,5 s razem z tickiem (wcześniej co 0,25 s) |
| AT2 | 2026-12-14 | Sweet spot Q Aatroxa skraca Deathbringer Stance o 4 s | Bez zmian: kit odejmuje 2 s za trafienie i 4 s za sweet spot |
| KI1 | 2026-12-13 | Wilk, poziom 3 bez itemów: 5 ugryzień, pierwsze po około 0,63 s, kolejne co około 1,78 s. Z Phantom Dancer (AS 1,064): co 1,50–1,54 s, pierwsze po 0,76 s (inna animacja), 6 ugryzień | Czas ataku Wilka 1,8 s / (1 + 25% bonusowego AS), pierwsze ugryzienie stałe 0,63 s |
| KS1 | 2026-12-13 | Q Kai'Sy od startu animacji: 0,396 / 0,563 / 0,688 / 0,861 / 0,993 / 1,160 s. Po ewolucji 12 trafień od 0,396 do 1,229 s | Kit używa zmierzonych czasów każdego pocisku |
| KS2 | 2026-12-13 | Kai'Sa poziom 18 z dwoma shardami AD: Q 44,2/100 AD · W 0/100 AP · E 30,6/100% AS | Do ewolucji liczą się itemy i wzrost z poziomu, bez run i shardów |
| KS4 | — | Kai'Sa z Muramaną i Manaflow Band. Poziom 1 pokazuje 66,9/100 AD, poziom 12 odblokowuje Q przy ok. 40 AD z Awe | 250 many z runy daje pośrednio 5 AD przez Awe. Na poziomie 1 mamy 35 + 0,02 × 1595 = 66,9 AD. |
| GR2 | 2026-12-13 | Panel: lvl 1 + 105% → 0,643 · lvl 1 + 150% → 0,651 · lvl 18 + 150% (201% łącznie) → 0,891, Ratio 0,490 | Panel pokazuje tempo przeładowania, nie AS (zgodne z wiki). Arkusz AS bez zmian. Wzór przeładowania interpoluje odczyty z panelu, czas = 1 / tempo + 0,04 s |
| GR1 | 2026-12-13 | Od drugiego strzału do kolejnego ataku: lvl 1 2,16 s · lvl 15 1,52 s · lvl 1 + 105% AS 1,60 s. Dobranie jednego naboju: start po 2,24 / 1,51 / 1,60 s od strzału, trwa 1,23–1,29 s | Wzór przeładowania dopasowany do pomiarów. Dobranie naboju: czeka czas pełnego przeładowania, trwa 1,26 s, blokuje atak. Odstęp strzałów 1,52 / 1,10 / 0,76 s: drugi strzał po 0,07 + 0,69 / AS (GR2 otwarte) |
| GW1 | 2026-12-13 | Q od startu: 0 ładunków 0,10 i 0,50 s · 1 ładunek 0,10 / 0,43 / 0,50 s · 4 ładunki 0,11 / 0,20 / 0,30 / 0,36 / 0,44 / 0,51 s | Czasy cięć z nagrania. Cięcie za pierwszy ładunek pada ostatnie |
| HW1 | 2026-12-13 | Tiki lawy QE i tiki R zużywają ładunki WE | Każde trafienie i tik umiejętności zużywa ładunek |
| HW2 | 2026-12-13 | QW → WE w locie: WE zadaje obrażenia, pasywka nie wybucha. QQ → WE → AA: pasywka wybucha | Ładunek zużyty przez umiejętność należy do jej castu i nie dotyka znaku. Zużyty atakiem jest osobnym castem WE |
| IR1 | 2026-12-13 | CD E Irelii biegnie od drugiego użycia | Kit startuje CD przy E2. Bez E2 od końca okna (założenie) |
| K12 | 2026-12-13 | [Q → E ze sztyletem → AA](cases/combat/2026-12-13_katarina_k12.json) · 157 → 210 → 320 → 391 | E i sztylet trafiają osobno. W Custom wybierz dagger pickup i zaznacz Shunpo hits the enemy. Od E do AA licznik zmienia się po 57 klatkach przy 144 fps (396 ms). Symulacja daje 356 ms. K8 pozostaje przybliżeniem. |
| EZ1 | 2026-12-12 | Q nabija Seething Strike i Phantom, może dać 2 × 30 | test Guinsoo |
| EZ2 | 2026-12-12 | +15 z Recurve Bow na Q | test pełnego on-hitu |
| K3 | 2026-12-10 | sztylet i E nie dają stacku Rageblade, noże R dają | sztylet i E: tylko on-hit; R: on-hit i on-attack |
| K4 | 2026-12-10 | E na sztylet + atak odpala Electrocute; Q + E na sztylet też | E i sztylet to dwa osobne trafienia |
| K5 | 2026-12-10 | sztylet nie daje stacku Shojin, ale nakłada Liandry | sztylet to obrażenia z umiejętności (ActiveSpell), ale nie z umiejętności championa dla stacków Shojin; Shojin: stacki tylko ze slotów Q, W, E, R, wzmocnienie także pasywki (tooltip) |
| K6 | 2026-12-10 | liczniki przy ataku liczą nóż w pełni; Statikk ~3 razy w czasie R (start ze 100 ładunków) | `attack` z noża ma pełny licznik (15 ładunków Statikk na nóż: 1., ~8., ~15. nóż) |
| K7 | 2026-12-10 | Luden's 45 zamiast 182, Liandry też 25% | `procScale` w klasyfikacji trafienia; reszta efektów: A52, test K10 |
| K8 | 2026-12-10 | ~5 klatek dłuższy windup po sztylecie | nie modelujemy: to ~0,035 s, zapewne animacja podniesienia |
| K11 | 2026-12-13 | [Film z PBE, odczyty](cases/combat/2026-12-13_katarina_k11.json) · E W AA Q R E AA · 53 → 123 → 817 → 927 → 998 | W trafia w trakcie pełnego R. Drugie E podnosi Q, licznik rośnie tylko o 110 ze sztyletu. Osobny preset z `hit: false` dla drugiego E. |
| J1 | 2026-12-10 | stack Rev'd up wchodzi przy wypuszczeniu pocisku; panel 0,625 / 0,719 / 0,766 / 0,812 | zgodne z przewidywaniem; reguła w `Jinx.md` |
| J2 | 2026-12-10 | zmiana broni nie rusza timera ataku (ani reset, ani opóźnienie), w obie strony | reguła w `Jinx.md` |
| J3 | 2026-12-10 | 3 stacki minigunu: 2,28; po przełączeniu nadal 2,28; po wypuszczeniu pierwszej rakiety od razu 1,95, choć stacki zostają; po powrocie na minigun znów 2,28 | od pierwszej rakiety Rev'd up przestaje działać i wchodzi kara 10%: 0,625 × (1 + 0,9 × 2,348) = 1,946 (bonus bez Rev'd up 2,348, Q rank 1); przełączenie nie usuwa stacków (wygasają dalej jak przy minigunie, A54) |
| A55, A56 | 2026-12-10 | Voracity skraca też CD R; Shojin dostaje stack z każdego noża R (4 stacki bardzo szybko) | karta Voracity: sloty Q, W, E, R; kit: każdy nóż osobnym trafieniem także dla „raz na cast” |
| A53, A54 | 2026-12-10 | bez ataku stack spada co 2,5 s, po jednym; przy wybranych rakietach wygasają tak samo | kit: jeden timer wygasania niezależny od broni |
| J4 | 2026-12-12 | Jinx lvl 3, Phantom Dancer + Recurve Bow, rakiety. Po zniszczeniu wieży AS 1,083 → 1,354 | ×1,25 zgadza się po karze. Kilku stacków nie mierzono. |
| J7 | 2026-12-12 | Jinx lvl 4, Q2, Runaan. Solo 84. Para po 134 (kryt 270). Trzy cele A/B/C 184/134/134. Cztery A/B/C/D 184/134/184/184. | Dodatkowe rakiety eksplodują. Obserwacje pasują do 60% obrażeń rakiety. Rozstaw i wybór celów bolta są przybliżone. [Odczyty](cases/combat/2026-12-12_jinx_j4_m2_j7.json) |
| J5 | 2026-12-10 | rakiety co ~1,60 s (AS 0,625); minigun przy 3 stackach co ~1,205 s; od wypuszczenia do trafienia: minigun ~0,24 s, rakieta ~0,36 s | rakiety zgodne z danymi; czasy z danych (windup rakiety 16,875%, minigunu 17,7%; pociski 2000 i 2750) zostają. Otwarte: minigun ~2% szybszy niż AS z panelu (1,205 zamiast 1,231 s), a narastanie (1,48 / 1,34 / 1,25 s) wypada między modelem „AS z początku ataku” (1,56 / 1,38 / 1,29) a „zmiana AS skraca trwający timer” (1,39 / 1,31 / 1,23) |
| J6 | 2026-12-10 | wzór z wiki: 0,6 − 0,02 za każde 25% bonusowego AS, minimum 0,4 przy 250% | liniowo: cast = max(0,4; 0,6 − 0,08 × bonus AS) |
| K10 | 2026-12-10 | z Electrocute total 674 = 549 + 125 (pełny Electrocute); kometa z R 61, potem 48 bliżej (bez redukcji) | A52 odrzucone: runy nie są obcinane. 25% dostają tylko efekty z listy wiki (pole karty `takesProcScale`: Luden's, Liandry, Blackfire, Alternator, Scout's, Scorch); Hail of Blades to on-hit, więc i tak ma 25%. Dark Harvest bez obcięcia (nie ma go na liście) |
| K9 | 2026-12-10 | 15 par 25 magic + ~10,9 physical; pierwsze trafienie: last hit 36, total 47; razem 549 (R1, B. F. Sword) | dodatkowy nóż fizyczny pada **na początku**, razem z pierwszym: 25 + 2 × 10,875 = 46,75 ≈ 47; 15 × 25 + 16 × 10,875 = 549 |


