# Interakcje itemów i run: co liczy silnik, co sprawdzić w grze

Lista powstała 2026-12-10, po audycie wszystkich kart z wiki i testach A1–A45. Opisuje, jak efekty reagują **na siebie nawzajem**. Pojedyncze itemy są w kartach (`effects/`) i w `mechanics/items_runes.md`.

Przy każdym teście jest to, co liczy silnik, i co ma się stać w grze, jeśli silnik ma rację. Niepewne wybory silnika miały ID z `ASSUMPTIONS.md` (A46–A51, wszystkie sprawdzone). Testy Katariny i Jinx: `CHAMPION_TESTS.md`. Liczby podawaj jak dotąd, przeliczę je.

**Manekin:** HP ustaw tak, żeby nie schodziło poniżej progów (Cut Down: powyżej 60%), chyba że test mówi inaczej. Pancerz i MR manekina to 0 (wszystkie dotychczasowe liczby zgadzały się bez redukcji).

## Jak silnik dzieli obrażenia

Od audytu rdzenia (`docs/CORE_AUDIT.md`) silnik używa tagów obrażeń Riotu i nazwanych klas (opis: `effects/README.md`):

| Źródło | Tagi | Kto reaguje |
|---|---|---|
| umiejętność championa | ActiveSpell (+ AOE, Periodic z klasyfikacji w kicie) | „obrażenia z umiejętności” (Liandry, Blackfire, Luden's, kometa…) i „tylko umiejętności championa” (Shojin, Muramana, Horizon Focus, Manaflow) |
| atak | BasicAttack | efekty przy ataku i on-hit |
| aktywka itemu | ActiveSpell + Item | „obrażenia z umiejętności” i efekty nie-proc (Cheap Shot, Dark Harvest), ale nie „tylko umiejętności championa” (✔ Gunblade) |
| procki itemów i run, DoT-y | Proc (+ Item, + Periodic); wyjątki jak umiejętność: Unending Despair, Aftershock, Zaz'Zak, Squall | efekty „przy każdych obrażeniach” (Riftmaker, Presence of Mind, Alternator, Collector) |

Efekt nigdy nie reaguje na łańcuch obrażeń, który sam zaczął. Wzmocnienia (Cut Down, Liandry, Mandate…) działają na każdą instancję.

## 1. Obrażenia itemów a efekty „po umiejętności” (A46)

✔ **I1, I2 (2026-12-10):**
- Aktywki (Gunblade, Rocketbelt, Profane, Ravenous, Stridebreaker, Redemption) i Unending Despair odpalają Liandry i Blackfire i liczą się do Electrocute i Conqueror.
- Aftershock i Zaz'Zak odświeżają Liandry.
- Nie liczą się: Titanic Hydra (wzmocniony atak), palenie Sunfire, Titanborn.

✔ **I1b:** aktywka Gunblade odpala Luden's, Bastionbreaker, kometę, Scorch i Aery, ale nie daje stacku Shojin. Squall odświeża Liandry. Shojin nie wzmacnia też obrażeń aktywki.

## 2. Ticki DoT-ów a efekty „przy każdych obrażeniach” (A47)

✔ **I3, I4:** Riftmaker reaguje na ticki Liandry i Hatefog. Trzy DoT-y palą osobno, każde odświeża tylko swój wyzwalacz. Przy Liandry + Blackfire jest jedna liczba Riftmaker na tick: oba palenia tykają w tej samej chwili i gra pokazuje ich true damage razem (silnik liczy dwa procki, suma ta sama).

✔ **I3b:** aktywka Gunblade odpala Presence of Mind i Alternator, ale nie Manaflow Band. Ticki DoT-ów też je odpalają.

## 3. Wzmocnienia na obrażeniach itemów

✔ **I5, I6:** wzmocnienia działają też na true damage z Riftmaker i First Strike, a Shadowflame na DoT-y.
- Ahri, 314 AD, IE, CdG: atak 780; Riftmaker 117 po 20 s (780 × 14% × 1,08), 176 po 30 s; First Strike 75 (780 × 9% × 1,08).
- Ahri E 240 + 85% AP: 308 → 332 z CdG; z Shadowflame (190 AP) 401,5 × 1,08 × 1,2 = 520. Palenie Blackfire 65 → 70 → 93.

✔ **I5b:** bez First Strike i CdG Riftmaker daje 101 / 151 / 166 przy 20 / 30 / 33 s (722 × 14% / 21% / 23,1%). Czyli w I5 Riftmaker dolicza swój % od First Strike (194,6 + 18,9 = 213), a First Strike nie liczy 9% od Riftmaker.

## 4. Powtórzony on-hit z Rageblade

✔ **I7–I9 (Ahri lvl 1):** drugi on-hit to osobne trafienie, 0,15 s po wypuszczeniu ataku, przed samym atakiem.
- **Kraken** liczy ataki przy wypuszczeniu i drugie on-hity; obrażenia dostaje trzeci z nich: 3., 6., 8. atak, drugi on-hit 10. ataku, 13. atak. Wzmocnienie rośnie liniowo z brakującym HP (148 / 204 / 209), nie progami z wiki.
- **Terminus** zmienia formę także przy drugim on-hicie: na 7. ataku drugi on-hit Light, atak Dark, 8. atak Light.
- **BotRK** zadaje obrażenia drugi raz (70, 54, 39, 26, 13, 2 przy manekinie 1000 HP: zgodne z silnikiem).
- **Heartsteel, Grasp:** nie podwajają się, ale zużywa je to, co przyjdzie pierwsze, często drugi on-hit.
- Nie powtarzają się: Lethal Tempo, Sundered Sky, Hullbreaker, Fiendhunter.

- **Fatetaker** liczy inaczej niż Kraken: on-hity w kolejności, w jakiej lądują, z drugim on-hitem. Z Rageblade: 3., 6., 8., 10. atak, drugi on-hit 13., potem 15., 17., 19. (Silnik wcześniej w ogóle go nie odpalał: licznik z danych nie działał.)

## 5. Energized i Spellblade

✔ **I10 (Statikk + Rageblade):** atak daje 15 ładunków (6 + 9 ze Statikk). Statikk strzela na 1., 9. i na drugim on-hicie 16. ataku. Czyli:
- naładowany atak oddaje Statikk przy pierwszym swoim on-hicie, a z Rageblade to drugi on-hit, który wpada przed atakiem;
- drugi on-hit nie dokłada ładunków (RFC + Rageblade: zawsze 6 za atak), ale gdy atak dopełnia ładunek do 100, jego drugi on-hit od razu go oddaje. Bez Rageblade oddałby go dopiero następny atak (17.).

✔ **I11 (Katarina lvl 3, 0,75 AS, Lich Bane):** windup ataku po W spada z 29 do 19 klatek (silnik: 0,200 → 0,139 s), a następny atak ruszył po 1,264 s, szybciej niż normalne 1,333 s, więc cały cykl tego ataku jest szybszy. E resetuje atak (atak 0,17 s po E): do kitu Katariny.

✔ **I12 (Xerath lvl 1, Lich Bane + Muramana):** atak 118 + 16,8 = 134; Q 160 + Shock 42 (jeden na cast); atak po Q 134 + Lich Bane 86. Q w powietrze też uzbraja Lich Bane. Zgodne z silnikiem co do liczby.

## 6. Unieruchomienie i progi HP

✔ **I13:** Mandate wzmacnia wszystkie obrażenia, także aktywkę Gunblade. Cheap Shot według wiki:
- reaguje tylko na obrażenia, które nie są procami, więc nie na procki i DoT-y itemów;
- nie reaguje na obrażenia z tego samego castu i tego samego ticku co CC, czyli Xerath E nie, następne W tak;
- reaguje na unieruchomienie, blind, disarm, ground, nearsight, polymorph, silence i slow (od audytu rdzenia silnik zna typy CC, a W Xeratha nakłada slow).

✔ **I14:** atak 952, Collector dobija tym samym ciosem (999 true), Dark Harvest się nie odpala. Zgodne z silnikiem: Collector patrzy na HP po ciosie, Dark Harvest na HP przed nim.

## Wyniki

| Test | Data | Wynik | Co zmienione |
|---|---|---|---|
| A74 | 2026-12-13 | [Potwierdzenie z PBE](cases/combat/2026-12-13_items.json). Tiamat, Profane Hydra i Stridebreaker zachowują się jak Ravenous. | Brak resetu AA w całej czwórce. Titanic resetuje AA. [Testy](../engine/tests/pbe-hydra.test.ts) uwzględniają AS z przedmiotów. |
| A75 | 2026-12-13 | [Lifebloom Crown](cases/combat/2026-12-13_items.json). Przy 10% omnivampu ok. 5 AA przy 195 AD, z 40% life steal prawie pełna tarcza po 1 AA przy 189 AD. | Oba źródła zasilają Spring Faeries. Przy pełnym HP i 0 pancerza daje to 97,5 i 94,5 tarczy. Według opisu liczymy też nadwyżkę z drainów. Gracz potwierdził brak timera tarczy. Model używa wspólnej puli po 100 na wróżkę. |
| A76 | 2026-12-13 | [Briar, 835 HP, 340 MS](cases/combat/2026-12-13_items.json). Przy 459 / 69 / 541 HP Wit's End dał 34 / 45 / 30 obrażeń i 381 / 391 / 377 MS. | Przyjęto liniowe skalowanie od pełnego HP do 30%. Poprzedni próg 80% z danych zaniżał obie wartości pośrednie. Powyżej 65% HP brak pomiaru. |
| A78 | 2026-12-13 | Gravescourge bez zatrzymania ruchu. Duchy mają 600 MS, cel z 370 MS spada do 241. [Szacunki czasu](cases/combat/2026-12-13_items.json) od 0,3–0,5 do ok. 6 s. Osiem Flashy wystarczyło na trafienie, dziewięć już nie. | Slow 35%. Z danych PBE przyjmujemy 6 s pościgu, +5 MS za takedown i 1–4 s slowa. Skalowanie liniowe do 5 s pościgu jest przybliżeniem. Pomijamy promień kontaktu. |
| A79 | 2026-12-13 | [Briar, 1335 HP podczas Lifeline](cases/combat/2026-12-13_items.json). Po strzale wieży 19 widocznych przyrostów z 224 do 362 HP. | Model daje 361,94 HP. Każdy przyrost to 1/20 nominalnego leczenia przed pasywką Briar. Przyjęto 0,25–4,75 s co 0,25 s. Odczyty nie rozstrzygają, czy dodatkowy tick był ukryty w trafieniu. |
| A80 | 2026-12-13 | Locket i Redemption aktywują Staff of Flowing Water u właściciela i sojusznika. | Pozostałe efekty reagujące na leczenie lub osłonięcie sojusznika z itemów traktujemy analogicznie. |
| A81 | 2026-12-13 | Diadem of Songs leczy wyłącznie sojusznika, również przy niskim HP właściciela. | Consonance nie zwiększa przeżywalności właściciela przez bezpośrednie leczenie. |
| A82 | 2026-12-13 | HSP wzmacnia leczenie z Echoes of Helia. | Uwzględniamy HSP przy wydaniu zgromadzonych ładunków. |
| Senna · Diadem + Helia | 2026-12-15 | [Klatki z 15-11-50.mp4](../reports/senna/helia-diadem.png). Walka AA bez Q/R. Sion 64,12–64,35 s +11 i +56, ładunki 36 → brak liczby. Brand 130,15–130,45 s +11 i +71, 90 → 31. | Consonance może uruchomić Soul Siphon. Częstotliwość, rozliczenie nadmiaru i dokładny przelicznik pozostają otwarte. |
| A83 | 2026-12-13 | Dream Maker przekazuje obie bańki temu samemu sojusznikowi. Po 8 s gotowa jest kolejna para. | Jeden wspólny cooldown. Zakładamy gotowość na starcie. [Testy przedmiotów](../engine/tests/pbe-items.test.ts) obejmują A75–A76 i A78–A83. |
| A66 | 2026-12-13 | [Lifeline](https://wiki.leagueoflegends.com/en-us/Hexdrinker) uwzględnia cios, który zbiłby HP poniżej progu. | Po blokach i uwzględnieniu dostępnych tarcz sprawdzamy przewidywane HP. Tarcza lub bonusowe HP chronią już przed tym ciosem. Obejmuje też Protoplasm Harness. |
| A67 | 2026-12-13 | [Shield](https://wiki.leagueoflegends.com/en-us/Shield) | Wśród pasujących tarcz pierwsza znika najwcześniej wygasająca. Wyjątki z pierwszeństwem to Adaptive Defenses Camille i Black Shield Morgany. |
| A68 | 2026-12-13 | [Pomiary Briar](cases/combat/2026-12-13_briar_shen.json). Przy 425 i 377 HP model daje 1,45 i 1,83 HP/s oraz końcowe 436,25 i 391,16 HP wobec 437 i 391 w grze. | Second Wind przez 8 s, Doran’s Shield przez 6 s według PBE. Trafienie odświeża czas. Krok 0,5 s i liniowa skala [Doranu](https://wiki.leagueoflegends.com/en-us/Doran%27s_Shield) to przybliżenia. Model uwzględnia [pasywkę Briar](https://wiki.leagueoflegends.com/en-us/Briar) dla leczenia. |
| A69 | 2026-12-13 | Konwencja symulatora dla Bone Plating. | Każdy fizyczny AA celu lub porcja ciągłych obrażeń to oddzielne zdarzenie. Liczba zużytych bloków zależy od odstępów między trafieniami. |
| A70 | 2026-12-13 | [Nimbus Cloak](https://wiki.leagueoflegends.com/en-us/Nimbus_Cloak) używa skróconego CD. Teleport ma zawsze najwyższy próg. | PBE daje 15% do 100 s, 35% do 250 s i 45% powyżej. Aktywne bonusy nie sumują się. |
| A71 | 2026-12-13 | [Item haste](https://wiki.leagueoflegends.com/en-us/Haste) obejmuje też pasywki. | Stałe limity trafień oznacza pole static. |
| A72 | 2026-12-13 | [Jack of All Trades](https://wiki.leagueoflegends.com/en-us/Jack_of_All_Trades) liczy procent bazowej regeneracji HP i many. | Płaska regeneracja pomijana. Doran’s Shield daje jeden typ statystyki za HP. |
| A73 | 2026-12-13 | [Shen lvl 6](cases/combat/2026-12-13_briar_shen.json) z 60 bonusowego HP. Zakres R 129–206,4. Licznik [Axiom](https://wiki.leagueoflegends.com/en-us/Axiom_Arcanist) wzrasta o ok. 24,7 na cast także po dodaniu 48% HSP. | Pozostaje model addytywny. Licznik pasuje do 12% górnej wartości. Dla celu na pełnym HP model przewiduje 144,48 bez itemów i 206,4 z Idolami. Nie zmierzono faktycznej tarczy. |
| A77 | 2026-12-13 | [Fiendhunter Bolts](https://wiki.leagueoflegends.com/en-us/Fiendhunter_Bolts) działają on-attack. | Pocisk wystrzelony przed R nie zużywa ładunku. Zużycie nie odnawia 8 s. |
| A84 | 2026-12-13 | [Celestial Opposition](https://wiki.leagueoflegends.com/en-us/Celestial_Opposition) chroni od pierwszego trafienia. | Ochrona trwa jeszcze 2 s bez odświeżania. [True damage](https://wiki.leagueoflegends.com/en-us/True_damage) omija redukcję. |
| A57 | 2026-12-13 | Darius lvl 1, 37/32 → 40/34. | Titanborn uwzględnia bazowe odporności. |
| A58 | 2026-12-13 | Z umiejętności Ezreala Red Buff uruchamia Q. [Crest of Cinders](https://wiki.leagueoflegends.com/en-us/Crest_of_Cinders) ma tabelę 1–20. | On-hit, 3 ticki od razu, po 1 i 2 s. Każdy po max(5, poziom). Kolejne trafienia odświeżają czas. Slow trwa 3 s. |
| A59 | 2026-12-13 | [Aspect of the Dragon](https://wiki.leagueoflegends.com/en-us/Dragon_Slayer#Aspect_of_the_Dragon) | 75 na 25:00, +15 co 2 min do 225 na 45:00. Ticki po 0,25 / 1,25 / 2,25 s. |
| A60 | 2026-12-13 | [Hand of Baron](https://wiki.leagueoflegends.com/en-us/Hand_of_Baron) podaje np. 26 AD i 43 AP na 30:00. | Korzystamy z tabeli co 2 min. Między punktami interpolujemy liniowo, czas gry zastępuje moment zabicia Barona. |
| A61 | 2026-12-13 | [Gunblade](https://wiki.leagueoflegends.com/en-us/Hextech_Gunblade) 282 → 291 na lvl 18 → 20. | Kontynuacja skalowania. Dla 98 AP otrzymujemy 282,4 → 291,58. Hextech Soul ma 50 na 18 i 52,94 na 20. |
| A62 | 2026-12-13 | Tooltip Titanborn na PBE podaje on-hit, obrażenia adaptacyjne, slow na 0,5 s i CD 7 s. | Zmieniono stały typ magiczny na adaptacyjny. Slow dla dystansowych z własnym bonusem rozmiaru wynosi 28,75% (HUD 29%). |
| A64 | 2026-12-13 | Klepto daje 2 ładunki na 10 s. Q Ezreala i Gangplanka zużywa jeden przy trafieniu. | Zużycie nie przesuwa terminu wygaśnięcia drugiego. CD 2 s pochodzi ze [starszego opisu](https://wiki.leagueoflegends.com/en-us/Kleptomancy), bez osobnego pomiaru na PBE. |
| A65 | 2026-12-13 | Ezreal lvl 1, Guardian wyświetla 66. Licznik blokady pokazał 91, 96 i 86. | Z 128 AP i 10 bonus HP wychodzi 66,2 × 1,30 = 86,06. Z aktywnym Rapidsem (+40 AP) 96,46. [HSP](https://wiki.leagueoflegends.com/en-us/Heal_and_shield_power) uwzględniamy. Stan buffów i pełne zużycie tarcz są nieznane, 91 pozostaje niewyjaśnione. |
| A74 | 2026-12-12 | [Katarina lvl 1, 0,658 AS, 144 fps](cases/combat/2026-12-12_katarina_a74.json). Ravenous bez resetu (216 i 222 klatki między zamachami), Titanic z resetem (83 klatki między trafieniami, potem 220). | [Testy](../engine/tests/pbe-hydra.test.ts) potwierdzają obecny model resetu. Potwierdzenie dla pozostałych przedmiotów zapisano 13.12. |
| M2 | 2026-12-12 | Cztery pełne Flashe, licznik Energized 32 → 48 → 65 → 82 → 98. | Flash ładuje Energized. Wynik odpowiada 1 za 24 jednostki z przenoszeniem reszty. |
| J7 | 2026-12-12 | Fishbones + Runaan na dwóch celach po 134 zamiast 84 na jednym. | Nakładające się eksplozje, [wyniki dla 1–4 celów](CHAMPION_TESTS.md#wyniki). |
| A63 | 2026-12-12 | Jinx, Fleet + Statikk i Last Stand. Wspólne procki na AA 1, 9 i 17 z 20. MS 338 → 387, HP 94 → 107 i 113 → 127, potem +14. Obrażenia 127 fizycznych i 66 magicznych. | Wspólny cykl w miejscu potwierdzony. Osobno pozostaje ładowanie w ruchu. |
| M1 | 2026-12-12 | Jinx + C44 bez Last Stand. Z daleka 151 z Fleet (+13 HP) i 151 bez Fleet. Flash do celu w locie 143, z miejsca lądowania 143, Flash od celu 151 lub kryt 302. | C44 używa dystansu przy trafieniu. Próba nie wyznacza progów odległości. |
| I1 | 2026-12-10 | aktywki i Unending Despair = umiejętność dla Liandry, Blackfire, Electrocute, Conqueror; Titanic, Sunfire nie | aktywki i wybrane procki mają tag `ability` |
| I2 | 2026-12-10 | Aftershock i Zaz'Zak odświeżają Liandry, Titanborn nie | jw. |
| I3 | 2026-12-10 | Riftmaker od ticków Liandry i Hatefog | notatka karty |
| I4 | 2026-12-10 | zgodnie z silnikiem | — |
| I5 | 2026-12-10 | 780 + 117 / 176; z First Strike 213 + 75 | zatrzymana pętla First Strike ⇄ Riftmaker (A50) |
| I6 | 2026-12-10 | E 308/332/520, palenie 65/71/93 | — |
| I7 | 2026-12-10 | Kraken: 3., 6., 8., drugi on-hit 10., 13.; 148/204/209 | Kraken liczy przy wypuszczeniu + drugie on-hity; wzmocnienie liniowe |
| I8 | 2026-12-10 | Terminus zmienia formę przy drugim on-hicie | drugi on-hit jako osobne trafienie |
| I9 | 2026-12-10 | BotRK powtarza się; Heartsteel i Grasp zabiera drugi on-hit; reszta się nie powtarza | Heartsteel i Grasp bez warunku `repeat: false` |
| I1b | 2026-12-10 | Gunblade odpala Luden's, Bastionbreaker, kometę, Scorch, Aery; Shojin nie; Squall odświeża Liandry | Shojin bez obrażeń itemów |
| I3b | 2026-12-10 | Gunblade odpala Presence of Mind i Alternator, Manaflow nie | notatki kart |
| I5b | 2026-12-10 | 722 + 101 / 151 / 166 | A50 potwierdzone |
| A46, A47 | 2026-12-10 | Shojin nie wzmacnia Gunblade; ticki DoT odpalają Alternator i Presence of Mind | — |
| Fatetaker | 2026-12-10 | 3., 6., 8., 10., drugi on-hit 13., 15., 17., 19. | licznik w kolejności lądowania; naprawiony błąd: `every` z wartością z danych nigdy nie strzelał |
| I10 | 2026-12-10 | Statikk na 1., 9., drugim on-hicie 16. | naładowany atak oddaje Energized przy pierwszym on-hicie; drugi on-hit daje ładunki (A51) |
| I11 | 2026-12-10 | windup 29 → 19 klatek, następny atak po 1,264 s | — |
| I12 | 2026-12-10 | 134; 160 + 42; 134 + 86 | — |
| I13 | 2026-12-10 | Mandate działa na wszystko (Gunblade); Cheap Shot z wiki | notatka karty, CC poza unieruchomieniem w `TOOL_PLAN.md` |
| I14 | 2026-12-10 | Collector dobija ciosem, Dark Harvest nie | — |
| Gunblade | 2026-12-10 | nie odpala Muramany ani Horizon Focus; odpala Cheap Shot (po wcześniejszym CC) i Dark Harvest | potwierdzone klasy `championAbility` i `nonProc` z audytu rdzenia |
| A51 | 2026-12-10 | RFC + Rageblade zawsze 6 za atak; drugi on-hit oddaje ładunek dopełniony przez ten sam atak | drugi on-hit bez ładunków, za to oddaje gotowy |
