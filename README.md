# LoL Simulator

Build calculator, combat simulator and build optimizer for League of Legends, made for the new season on **PBE (patch 27.1)**. It runs in the browser: **https://kaperagamedesign.github.io/LoL_Simulator/**

Most of the documentation is written in Polish. The interface is in English.

> Fan-made project, not endorsed by Riot Games. It does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. League of Legends and Riot Games are trademarks or registered trademarks of Riot Games, Inc. Game data and icons come from PBE files via [CommunityDragon](https://www.communitydragon.org/).

**Run it locally** (Node 22.6 or newer, no dependencies to install):

```sh
cd engine
npm run app          # http://localhost:4173
npm test             # all tests
npm run build:site   # static copy in site/, the same one GitHub Pages publishes
```

The repository holds everything the calculator needs: normalized PBE data in `data/normalized/`, effect cards in `effects/`, presets and icons. The raw game files (`data/cdragon/`, about 300 MB) are left out. `python scripts/fetch_data.py` downloads them again; they are needed for `npm run kit` and for refreshing the data.

---

Kalkulator, symulator walki i optymalizator buildów do League of Legends, pisany **wyłącznie pod nowy sezon (PBE, patch 27.1)**. Plan, etapy i lista rzeczy odłożonych: [TOOL_PLAN.md](TOOL_PLAN.md).

**Strona:** w folderze `engine` uruchom `npm run app` i otwórz http://localhost:4173. Dwie kolumny A i B mają arkusz statów, wartości efektów, walkę w trybach Sustained, Burst i Custom, przeżywalność i optymalizator. Wersja publiczna buduje się sama po każdym pushu na `main`.

**Championowie:** 50 postaci ma pełny kit walki ([lista z rotacjami](#domyślne-rotacje)). Pozostałe mają arkusz statów, ataki podstawowe i aktywki itemów.

**[Dodawanie championów](docs/CHAMPION_KITS.md)** — w `engine` uruchom `npm run kit -- Ezreal Q` dla danych jednego slotu albo `npm run kit -- Ezreal` dla całej postaci. `npm run test:kits` sprawdza zarejestrowane kity i wspólne mechaniki.

**Symulacja walki bez strony:** scenariusze w `scenarios/*.json`; w folderze `engine` uruchom `npm run sim` (albo `npm run sim -- nazwa_scenariusza`). Raporty trafiają do `reports/sim/`.

| | patch | wersja w plikach | rola |
|---|---|---|---|
| **PBE** (sezon 2027) | 27.1 | [17.1.8488180](reports/pbe-8488180/README.md) | **źródło prawdy** |
| Live | 26.24 | 16.24.8469498 | tylko do listy zmian sezonu |

Riot numeruje patche „rok.numer” (27.1), a pliki gry mają numer o 10 niższy (17.1). Premiera 27.1: ~7.01.2027. PBE zmienia się prawie codziennie, więc przed pracą warto odświeżyć dane.

## Optymalizator

Przycisk **Optimizer** prowadzi pod wyniki walki. Wybierz A lub B. Ustaw wcześniej cel, poziom, drzewka run i rotację w kalkulatorze. Sustained domyślnie maksymalizuje DPS do końca okna lub śmierci celu, Burst i Custom sumę obrażeń w główny cel. Gdy cel ginie w trakcie rotacji, suma obrażeń rośnie z czasem zabicia, więc buildy, które zabijają, są w rankingu obrażeń na górze i porządkuje je DPS do chwili zabicia (kolumna Time ma dopisek „kill”). W **Rank by** można też wybrać sumę leczenia i tarcz dla sojusznika albo **Duel score**.

**Duel score** łączy obrażenia z przeżywalnością w walce 1 na 1. Dla każdego buildu optymalizator powtarza tę samą rotację pod coraz większymi obrażeniami, w połowie fizycznymi i w połowie magicznymi przed odpornościami, i szuka największego przychodzącego DPS, przy którym postać kończy rotację z co najmniej 1 HP. Wynik to ten limit pomnożony przez ułamek HP i tarczy celu, który build zdążył zabrać. W Sustained walka trwa do zabicia celu lub końca okna, w Burst i Custom przez całą rotację razem z przygotowaniem. Tabela pokazuje osobno wynik, zadawany DPS, maksymalny przychodzący DPS, odzyskane HP i pochłonięte obrażenia. Gdy dwa buildy zabijają cel z tym samym wynikiem, wyżej jest szybszy.

**Use item actives** (w nagłówku optymalizatora i w ustawieniach walki, domyślnie włączone) każe postaci samej używać aktywów posiadanych przedmiotów, gdy tylko są gotowe i w zasięgu. Dzięki temu testowany przedmiot z aktywem, np. Hextech Gunblade, liczy się w całości także przy stałej rotacji Custom. Aktyw wpisany ręcznie w rotację jest używany tylko w tym miejscu. [Reguły](mechanics/auto_actives.md).

1. Zaznacz sloty do wymiany. Reszta zostaje w buildzie. W **Add items** zaznacz pulę i kliknij **Done**. Dwa sloty i pięć przedmiotów dają dziesięć zestawów przed odrzuceniem konfliktów.
2. W każdym zmienianym wierszu run lub shardów zaznacz wszystkie rozważane opcje, również obecną, jeśli ma brać udział. Puste wiersze zachowują ustawienie z kolumny. Przy trzech aktywnych wierszach drugiego drzewka sprawdzane są wszystkie pary wierszy. Do porównania samych run wyczyść pulę przedmiotów i odznacz sloty.
3. **Optimize** sprawdza kombinacje lokalnie w Web Workers. Pasek liczy także odrzucone zestawy. **Stop** pokazuje częściowy ranking. **Apply** przenosi wynik do kolumny, **Undo** przywraca poprzedni build.

**Filter results** działa po obliczeniach na maksymalnie 100 000 najlepszych wyników, po 25 na stronę. Przy remisie wygrywa niższa cena. **Max gold** obejmuje cały ekwipunek. **+ Stat** dodaje zakres i kolumnę z łączną wartością z arkusza Stats (w tym poziom, runy i buffy, zgodnie z przełącznikiem in-combat stats). Procenty wpisuj jako np. 25 dla 25%. Kliknięcia ikon przedmiotów kolejno wymagają przedmiotu, wykluczają go i usuwają warunek. Wszystkie warunki obowiązują jednocześnie. Wyniki są w pamięci do zmiany konfiguracji lub odświeżenia strony.

Pod pulą przedmiotów w **Item settings** ustawisz początkowe stacki nawet dla przedmiotu, którego nie ma w kolumnie. Yun Tal domyślnie startuje z 25% zdobytego crit, chyba że kolumna ma własne ustawienie. Odznacz **Fully stacked**, żeby zacząć od zera, lub wpisz wartość pośrednią w **Crit gained (%)**. Flurry jest osobnym efektem walki. **Apply** przenosi ustawienia wybranych przedmiotów do kolumny. **Reset to build defaults** przywraca wartości z kolumny lub domyślne.

**Rune settings** pojawia się pod pulą po zaznaczeniu runy z ustawieniami początkowymi. Dla każdej runy Legend można osobno podać liczbę stacków. **Fully stacked** przełącza między zerem a maksimum. **Apply** przenosi ustawienia run z wybranego wyniku. Reset ustawień run nie zmienia ustawień przedmiotów.

**Why incompatible?** przypisuje każdej odrzuconej kombinacji pierwszy konflikt. Kontrole obejmują duplikaty, grupy przedmiotów z limitem jednego egzemplarza w danych PBE i dedykowany slot butów bota. Sprawdź ostrzeżenia, szczególnie gdy Custom zawiera aktywkę wymienianego przedmiotu. Wyszukiwanie zachowuje rotację i korzysta z tych samych założeń co symulator. Pule są tymczasowe i nie trafiają do linku.

## Linia: fale, gold i miniony

Przycisk **Lane** prowadzi pod optymalizator. Widok odpowiada na pytania typu „od której fali Q i W zabijają castery” albo „ile golda mam na 6. poziomie”. Działa dla championów z kitem walki.

Założenie: jesteś sam na linii i dobijasz każdego miniona, więc dostajesz cały gold i cały XP z każdej fali. Tabela ma jeden wiersz na falę, z czasem dojścia fali na środek linii. Poziom, rangi i przedmioty w wierszu to stan z chwili, gdy fala dochodzi. Jej własny gold i XP liczą się od następnego wiersza.

1. Wybierz championa, linię (mid albo boczna) i koniec tabeli (10–30 min). **Runes** bierze stronę run z kolumny A albo B.
2. **Skill order** to siatka 18 poziomów. Kliknięcie komórki przenosi punkt z danego poziomu na tę umiejętność. Punkt niezgodny z limitami rang jest czerwony i nie zostaje wydany.
3. **Buy** w wierszu fali kupuje przedmiot przed tą falą, a w wierszu **Start** przedmioty startowe. Cena uwzględnia posiadane składniki. Gold poniżej zera jest czerwony, z informacją, ile brakuje. Kliknięcie kupionego przedmiotu cofa zakup.
4. **Rotation on a minion** to własna kolejność akcji, np. Q, W. Kolumny **Caster**, **Melee** i **Cannon** pokazują HP, które zostaje jednemu minionowi danego typu po tej rotacji rzuconej od pełnego HP. Nad tabelą jest numer pierwszej fali, od której dany typ ginie.

Statystyki minionów rosną z czasem jak w grze (HP, od 6. ulepszenia pancerz melee). Efekty run wymagające championa (keystony, Scorch, Cheap Shot) i efekty przedmiotów działające tylko na championów nie odpalają się na minionach. Działają za to bonusy przeciw minionom: 5 obrażeń z Doran's Ring, Doran's Shield i Tear oraz 90 obrażeń Statikk Shiv. Kity stosują własne reguły dla minionów tam, gdzie są w danych (lista w `mechanics/lane_view.md`).

Czego widok nie liczy: obrażeń od minionów, wieży i przeciwnika, dzielenia XP w duecie, rozkładu obrażeń obszarowych na całą falę, sprzedaży przedmiotów, zabić i asyst. Pełna lista założeń jest w rozwijanej notce pod tabelą i w `mechanics/lane_view.md`.

## Domyślne rotacje

| Champion | Sustained | Burst |
|---|---|---|
| [Aatrox](mechanics/champions/Aatrox.md) | R → Q → E → W | R → Q1 + E → W → Q2 → AA → Q3 → AA |
| [Ahri](mechanics/champions/Ahri.md) | R → E → Q → W → AA | R → E → Q → W → R → AA → R |
| [Akali](mechanics/champions/Akali.md) | R → Q → E → W → AA | Q → AA → R1 → E1 → E2 → W → AA → R2 → Q → AA |
| [Anivia](mechanics/champions/Anivia.md) | R → Q → E → AA | R on → Q → AA → E → R off |
| [Aphelios](mechanics/champions/Aphelios.md) | Q → R → AA | Q → AA → R → AA → W → Q → AA |
| [Aurora](mechanics/champions/Aurora.md) | Q → E → R → AA | Q1 → E → R → Q2 → AA |
| [Azir](mechanics/champions/Azir.md) | W → Q → R → AA | W → AA → Q → W → AA → E → R → AA |
| [Bard](mechanics/champions/Bard.md) | Q → AA | Q → AA → W → AA |
| [Camille](mechanics/champions/Camille.md) | E → R → Q → W → AA | E → AA → Q1 → R → AA → Q2 |
| [Ezreal](mechanics/champions/Ezreal.md) | R → Q → W → E → AA | R → E → W → Q → AA |
| [Fiora](mechanics/champions/Fiora.md) | R → E → Q → AA | R → Q → AA → E → AA → AA → Q |
| [Gangplank](mechanics/champions/Gangplank.md) | R → E → Q → AA | AA → E → E → Q → AA → R |
| [Graves](mechanics/champions/Graves.md) | R → Q → W → E → AA | AA → Q → AA → E → AA → R |
| [Gwen](mechanics/champions/Gwen.md) | R → E → Q → W → AA | E → AA → R → AA → R → AA → Q → R |
| [Hwei](mechanics/champions/Hwei.md) | E → W → Q → R → AA | WE → EQ → QW → R → AA |
| [Irelia](mechanics/champions/Irelia.md) | E → R → Q → AA | E1 → E2 → Q → AA → R → Q → AA → W |
| [Jinx](mechanics/champions/Jinx.md) | AA | W → E → rakiety → 3 × AA → R |
| [Kai'Sa](mechanics/champions/Kaisa.md) | E → W → Q → AA | W → R → AA → Q → AA → AA |
| [Karma](mechanics/champions/Karma.md) | R → Q → W → E → AA | R → Q → AA → W → AA |
| [Kassadin](mechanics/champions/Kassadin.md) | R → E → Q → W → AA | R → E → Q → W → AA |
| [Katarina](mechanics/champions/Katarina.md) | E → W → Q → R → AA | E → W → AA → Q → R → E → AA |
| [Kayle](mechanics/champions/Kayle.md) | R → Q → E → W → AA | Q → AA → E → AA → R → AA |
| [Kindred](mechanics/champions/Kindred.md) | W → E → Q → AA | W → E → AA → Q → AA → AA |
| [LeBlanc](mechanics/champions/Leblanc.md) | E → Q → R → W → AA | Q → R → W → E → AA |
| [Lissandra](mechanics/champions/Lissandra.md) | R → Q → W → E → AA | E → Q → W → R → AA |
| [Locke](mechanics/champions/Locke.md) | R → Q → E → W → AA | R → E → Q1 → Q2 → Q3 → AA → W → AA → AA |
| [Malzahar](mechanics/champions/Malzahar.md) | E → W → Q → R → AA | E → W → Q → R |
| [Mel](mechanics/champions/Mel.md) | Q → E → R → AA | E → Q → AA → W → AA → R |
| [Orianna](mechanics/champions/Orianna.md) | Q → R → W → AA | Q → R → W → AA → E → AA |
| [Rakan](mechanics/champions/Rakan.md) | W → R → Q → AA | W → R → Q → AA → AA |
| [Ryze](mechanics/champions/Ryze.md) | Q → E → W → AA | E → Q → W → Q → E → Q → AA |
| [Senna](mechanics/champions/Senna.md) | Q → W → R → AA | AA → Q → W → R → AA |
| [Seraphine](mechanics/champions/Seraphine.md) | Q → E → R → AA | E → Q → R → AA → AA |
| [Smolder](mechanics/champions/Smolder.md) | Q → W → R → E → AA | W → Q → E → R → AA → Q |
| [Soraka](mechanics/champions/Soraka.md) | Q → E → AA | Q → E → AA → AA |
| [Swain](mechanics/champions/Swain.md) | R → E → W → Q → AA | W → E → R → Q → AA → Q → R |
| [Sylas](mechanics/champions/Sylas.md) | E → Q → W → AA (bez R) | E → E → AA → W → AA → Q → AA |
| [Syndra](mechanics/champions/Syndra.md) | Q → E → W → R → AA | Q → E → W → R → AA |
| [Taliyah](mechanics/champions/Taliyah.md) | E → W → Q → AA | E → W → Q → AA → Q |
| [Udyr](mechanics/champions/Udyr.md) | Q → R → AA | Q → Q → AA → AA → R → AA → AA |
| [Varus](mechanics/champions/Varus.md) | W → Q → E → AA (detonacja przy 3 stackach) | AA → AA → AA → W → Q (1,25 s) |
| [Veigar](mechanics/champions/Veigar.md) | Q → W → R → AA | E → W → Q → R → AA |
| [Vel'Koz](mechanics/champions/Velkoz.md) | E → W → Q → R → AA | E → W → Q → R → AA |
| [Viego](mechanics/champions/Viego.md) | E → W → Q → R → AA | E → W → AA → Q → AA → R → AA |
| [Viktor](mechanics/champions/Viktor.md) | Q → E → R → AA | E → Q → AA → R → AA |
| [Volibear](mechanics/champions/Volibear.md) | R → E → Q → W → AA | E → R → Q → W → AA → W |
| [Xayah](mechanics/champions/Xayah.md) | W → Q → E → AA | W → Q → AA → AA → R → E |
| [Xerath](mechanics/champions/Xerath.md) | W → Q → E → R → AA | W (środek) → Q → E → R |
| [Yone](mechanics/champions/Yone.md) | E → Q → W → R → AA | E → Q → AA → W → R → AA → E |
| [Yunara](mechanics/champions/Yunara.md) | R → Q → W → AA | R → W → AA → AA → AA → E → AA → AA |
| [Ziggs](mechanics/champions/Ziggs.md) | Q → E → W → R → AA | E → W → Q → R → AA |

W Sustained AA blokuje kolejne pozycje nawet podczas swojego cooldownu. Kliknięcie umiejętności w „Not used” dodaje ją przed AA. Przycisk **Restore default** przywraca priorytety postaci. W Burst pierwsza pozycja na liście jest domyślna. Zapisane wybory pozostają dostępne. W Custom kliknij W Ezreala, żeby wybrać cel znaku, lub E, żeby zmienić kierunek i długość blinka.

## Ruch i porównanie obrażeń

W panelu **Position** wybierz **AA range per build** (domyślnie) albo **Fixed distance** (wspólna odległość A i B). Pierwsza opcja ustawia każdą postać na jej zwykłym zasięgu AA bez jednorazowego bonusu RFC. Druga pozwala porównać, kto szybciej wejdzie w zasięg z tej samej pozycji.

| Movement | Zachowanie |
|---|---|
| Approach when needed | Domyślnie. Postać podchodzi na zasięg następnej akcji i staje. Dojście i cooldown mogą się pokrywać. |
| Kite between attacks | Postać też podchodzi, a wolny czas po windupie wykorzystuje na ruch po łuku wokół celu. Pole obok trybu ustala opóźnienie reakcji w ms. Wartość 0 daje idealny kiting. |
| Stand still | Brak chodzenia. Akcje poza zasięgiem są pomijane z ostrzeżeniem. Umiejętności przemieszczające nadal działają. |
| Legacy · ignore range | Tryb teoretyczny zachowuje dawne ostrzeganie zamiast pomijania ataków poza zasięgiem lub bez many. Poszczególne efekty nadal mają własne warunki. |

Obrażenia, DPS i wykres dotyczą pierwszego celu. W **Custom** kliknij krok z umiejętnością obszarową i ustaw **Targets hit** (łącznie z głównym celem). Jeśli obrażenia otrzyma ktoś jeszcze, **All targets** automatycznie pokaże sumę i źródła obrażeń na kolejnych celach. Po ustawieniu **Combat Start** liczą się tylko trafienia od tego momentu. Wynik uwzględnia obrażenia ponad pozostałe HP.

Pociski Runaan trafiają w inne dostępne cele grupy, do limitu przedmiotu. Gdy w całej rotacji jest tylko jeden cel, przedmioty wymagające drugiego przeciwnika domyślnie dodają jednego pobliskiego manekina poza obszarem eksplozji. Wyłącz **Add a nearby dummy** w ustawieniach celu, żeby zasymulować 1 na 1.

Dla rakiet Jinx z Runaanem **Targets hit** określa liczbę celów trafionych głównym wybuchem. Przy dwóch celach dodatkowa rakieta trafia też główny cel eksplozją. Od trzech celów w edycji AA możesz zmienić **Runaan rocket splash**. Domyślnie dodatkowe eksplozje trafiają tylko główny cel poza bezpośrednim trafieniem. **Tight group** obejmuje całą grupę, a **Last target on the edge** zakłada, że ostatni cel jest w zasięgu tylko pierwszej dodatkowej eksplozji. To uproszczone warianty rozstawienia.

Oś czasu pokazuje ruch oraz Energized, a **Hit log** zawiera odległość przy trafieniu i procenty modyfikatorów. Pełny log obejmuje również przygotowanie przed Combat Start.

Scenariusz JSON może zawierać np. `"movement": "kite", "reactionMs": 150, "distance": 900, "primaryOnly": true`. Bez `distance` startuje na zasięgu AA. Dozwolone tryby to `approach`, `kite`, `stand`, `legacy`. Panel zawsze mierzy główny cel, a scenariusze CLI zachowują sumę dla wszystkich celów combo, chyba że podasz `primaryOnly`. [Założenia i testy ruchu](docs/MOVEMENT.md).

## Przeżywalność

W **Survivability, healing & shields** wyróżniony wiersz **Max incoming DPS** podaje oszacowany maksymalny DPS przeciwnika przed redukcjami, przy którym postać utrzymuje co najmniej 1 HP przez cały czas swojej walki. Limit uwzględnia też leczenie, w tym kradzież życia, tarcze i redukcje obrażeń. Każdy typ obrażeń jest osobnym testem. Przy porównywaniu buildów zwróć uwagę na czasy walki. Procent pokazuje zmianę względem samych HP i odporności.

Domyślnie przeciwnik wykonuje 1 atak fizyczny na sekundę. Pierwsze trafienie wypada w połowie odstępu między atakami. Wartość 0 włącza ciągłe obrażenia fizyczne. Obrażenia magiczne i nieuchronne zawsze są ciągłe. Gdy walka kończy się przed pierwszym atakiem, wynik fizyczny jest nieznany. Iloczyn DPS i czasu to szacunek przed redukcjami. Wiersz **HP lost to damage** pokazuje, ile HP faktycznie ubyło po uwzględnieniu obrony i tarcz, przed odjęciem odzyskanego zdrowia.

## Od czego zacząć

| Plik | Co tam jest |
|---|---|
| [TOOL_PLAN.md](TOOL_PLAN.md) | wizja toola, architektura, etapy i ich stan, decyzje, lista rzeczy odłożonych |
| [AGENTS.md](AGENTS.md) | instrukcja dla agenta: jak wynik trafia na ekran, gdzie wpiąć nowy kit, co uruchomić przed oddaniem zmian |
| [docs/CHAMPION_KITS.md](docs/CHAMPION_KITS.md) | dodawanie championów: kolejność pracy, gotowe funkcje, przykłady mechanik |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | **format danych dla toola**, konwencje, zasady utrzymania |
| [docs/MOVEMENT.md](docs/MOVEMENT.md) | ruch i zasięg w symulacji: założenia, testy, ograniczenia modelu |
| [docs/CORE_AUDIT.md](docs/CORE_AUDIT.md) | audyt rdzenia silnika: tagi obrażeń wg Riotu, CC, kaskady, wiele celów; plan zmian |
| [mechanics/README.md](mechanics/README.md) | mechaniki gry: wzory walki, ekonomia, dżungla, itemy i runy, championowie |
| [effects/README.md](effects/README.md) | karty efektów: jak arkusz liczy pasywki itemów, run i championów |
| [verification/README.md](verification/README.md) | jak zapisujemy pomiary z gry i pytania do sprawdzenia |
| [verification/PRACTICE_TOOL_TESTS.md](verification/PRACTICE_TOOL_TESTS.md) | co sprawdziliśmy w grze i co zostało |
| [verification/CHAMPION_TESTS.md](verification/CHAMPION_TESTS.md) | pomiary i otwarte pytania dla championów |
| [season-2027.md](season-2027.md) | co wiadomo o nowym sezonie (artykuły, zapowiedzi) |
| [data/derived/diff_live_vs_pbe.md](data/derived/diff_live_vs_pbe.md) | co faktycznie zmienia się w plikach gry live → PBE |

## Struktura

```
LoL tool/
├─ TOOL_PLAN.md, season-2027.md, AGENTS.md
├─ .github/workflows/pages.yml   ← publikacja strony na GitHub Pages po pushu na main
├─ docs/                         ← format danych, dodawanie championów, ruch, audyty, plan UI
├─ engine/                       ← silnik (TypeScript) bez zależności
│  ├─ src/                       ← arkusz statów, wzory, tooltipy
│  │  └─ combat/                 ← silnik walki: zdarzenia, obrażenia, procki, ruch, przeżywalność
│  │     └─ kits/                ← kity championów (50) i rejestr KITS
│  ├─ web/                       ← strona: kolumny A/B, rotacje, wyniki walki, optymalizator, linia
│  ├─ tests/                     ← testy silnika, kitów i zgodności z grą
│  ├─ tools/                     ← serwer strony, build site, podgląd kitów, raporty, skrypty porównań buildów
│  └─ draft/                     ← Draft desk: osobna strona do champion selecta (lokalne, poza gitem)
├─ presets/burst/                ← domyślne kombinacje Burst dla każdego kitu
├─ scenarios/                    ← scenariusze walki (JSON): champion, build, cel, timeline
├─ effects/                      ← karty efektów: logika pasywek itemów, run i championów (format: effects/README.md)
├─ mechanics/                    ← mechaniki gry (opisy + wzory, ze źródłami)
│  └─ champions/                 ← mechaniki, źródła i uproszczenia każdego kitu
├─ verification/                 ← testy zgodności z grą: cases/*.json + lista testów
├─ reports/pbe/                  ← GENEROWANE raporty: jakość danych, tooltipy i wzory
├─ reports/pbe-<build>/          ← co zmieniło dane odświeżenie PBE
├─ reports/sim/                  ← GENEROWANE raporty symulacji walki (.md i .json z pełnym logiem)
├─ scripts/
│  ├─ fetch_data.py              ← pobiera dane i grafiki
│  ├─ normalize.py               ← robi data/normalized (dane dla silnika)
│  ├─ derive_data.py             ← robi data/derived (diff live vs PBE, jednostki mapy)
│  ├─ sr_constants.py            ← stałe Summoner's Rift → mechanics/datamined_sr_constants.md
│  └─ lib/hashes.py              ← odczyt zahaszowanych nazw z plików gry
├─ sources/screenshots/          ← zrzuty z gry i postów devów (dowody)
├─ data/
│  ├─ cdragon/{pbe,live}/        ← surowe pliki gry i klienta (CommunityDragon)
│  ├─ normalized/pbe/            ← DANE DLA TOOLA
│  └─ derived/                   ← diff live vs PBE, jednostki mapy, konfiguracja SR
└─ images/
   ├─ cdragon/pbe/               ← ikony PBE: itemy, runy, umiejętności, championowie, jednostki mapy
   └─ ddragon/                   ← splash i loading arty, minimapy (tego nie ma w CommunityDragon)
```

Tylko lokalnie, poza gitem: `builds/` (poradniki buildów i run dla konkretnych postaci), `engine/draft/` (Draft desk), `sources/`, `archive/` (migawki danych sprzed odświeżeń), pozostałe katalogi w `reports/`, surowe `data/cdragon/`, `images/ddragon/` oraz generowane `site/`.

## Dane

- **Dla toola:** `data/normalized/pbe/` (championowie, itemy, runy, teksty). Format: [docs/DATA_MODEL.md](docs/DATA_MODEL.md).
- **Surowe:** `data/cdragon/pbe/game/` (pliki `.bin.json`: dokładne liczby i wzory) oraz `client/` (JSON-y klienta).
- **Zestawienia:** `data/derived/`:
  - `units_*.json`: staty potworów i minionów;
  - `sr_classic_*.json`: fale, krzywa XP, czasy śmierci;
  - `map_units.md`;
  - `diff_live_vs_pbe.md`.
- Itemy z ID `22xxxx` to warianty Areny, `32xxxx` to warianty ARAM-u i innych trybów. Bazowe itemy SR mają ID 4-cyfrowe.

## Grafiki

| folder | co |
|---|---|
| `images/cdragon/pbe/items/` | ikony itemów (`{id}.png`), w tym nowe z sezonu 2027 |
| `images/cdragon/pbe/perks/`, `perkstyles/` | ikony run i drzewek (`{id}.png`) |
| `images/cdragon/pbe/champion-icons/` | ikony championów po ID (`266.png`) |
| `images/cdragon/pbe/abilities/` | ikony umiejętności (`Aatrox_Q.png`, `_P` = pasywka) |
| `images/cdragon/pbe/map-units/`, `minimap-icons/` | potwory, smoki, Baron, miniony, ikony minimapy |
| `images/cdragon/pbe/summoner-spells/`, `arena-augments/` | czary przywoływacza, augmenty Areny |
| `images/ddragon/splash/`, `loading/` | splash i loading art bazowego skina (`Aatrox_0.jpg`) |
| `images/ddragon/map/` | minimapy (SR = `map11.png`) |

Ikony petów dżunglowych to ikony itemów 1101 (Scorchclaw), 1102 (Gustwalker), 1103 (Mosstomper).

## Odświeżanie danych

Z folderu `LoL tool`, po kolei:
```powershell
python scripts/fetch_data.py
```
```powershell
python scripts/normalize.py pbe
```
```powershell
python scripts/derive_data.py
```
```powershell
python scripts/sr_constants.py
```
Potem w folderze `engine` (zgodność z grą i raport jakości):
```powershell
npm test
```
```powershell
npm run report
```
- Wymagania: Python 3.10+ z pakietem `xxhash` (`pip install xxhash`), Node.js 22.6+.
- `fetch_data.py` pozwala wznowić pobieranie tej samej wersji. Przy zmianie wersji zarchiwizuj katalog odpowiedniego zestawu (`data/cdragon/live` lub `data/cdragon/pbe`, dla PBE także `images/cdragon/pbe`) przed pobraniem. Skrypt zatrzyma się przy konflikcie wersji. Plik `.download.json` sygnalizuje niedokończone pobieranie. Normalizacja czeka na jego zakończenie. Opcja `--no-splash` pomija arty.

### Dwa zapisy kosztu i cooldownu

Pliki gry trzymają cooldown i koszt umiejętności dwa razy: w starszych tablicach `cooldownTime` i `mana` oraz w nowszych blokach `Cooldown.values` i `manaValues.values`. Gra i tooltipy używają nowszych. Starsze bywają nieaktualne (14.12.2026: 255 wpisów, m.in. W Locke'a, Mel, W Camille, W Kai'Sy, Q i R Kayle). `normalize.py` czyta nowsze, a starsze tylko gdy nowszych brak. `derive_data.py` pokazuje surowe starsze pola.

## Źródła

- **CommunityDragon**: https://raw.communitydragon.org, rozpakowane pliki gry (live i PBE). Indeks plików PBE: `https://raw.communitydragon.org/pbe/cdragon/files.exported.txt`.
- **Data Dragon**: https://ddragon.leagueoflegends.com, oficjalny CDN Riotu. Używamy go tylko dla artów, bo jego dane są live i bywają błędne.
- **LoL Wiki**: https://wiki.leagueoflegends.com/en-us/. Źródło czasów i zachowań, których nie ma w danych. Skrypty dostają 403 (Cloudflare), więc czytamy ją przez WebFetch albo przeglądarkę.
- **Riot API** (mecze, rankingi) wymaga klucza deweloperskiego. Będzie potrzebne do kalibracji ekonomii.
