# Plan UI i trybów obrażeń

> **Status:** specyfikacja z wizji użytkownika (2026-12-10). Decyzje D1–D6 podjęte (pkt 6). **Pierwsza wersja strony zrobiona 2026-12-10** (pkt 5), czeka na Twój przegląd i poprawki.
> Plan toola jako całości jest w `TOOL_PLAN.md`. Ten plik opisuje tylko, jak strona ma wyglądać i działać.

---

## 1. Zasady ogólne

- **Na żywo:** każda zmiana w setupie albo rotacji od razu przelicza staty, obrażenia i DPS. Nie ma przycisku „Licz”. Staty liczą się od razu, walki krok po kroku (kolumna A, B, potem survivability); w tym czasie stare wyniki są przygaszone, a nowa zmiana przerywa nieaktualne liczenie, więc strona nie blokuje przeglądarki.
- **Stan strony:**

  | Akcja | Wynik |
  |---|---|
  | F5 | setup, rotacja i tryb zostają |
  | „Clear build”, potem F5 | strona zostaje pusta |
  | twarde odświeżenie (Ctrl+Shift+R, Ctrl+F5, Shift+F5) | zachowuje buildy, do czyszczenia służy Clear build |

  - **Zapis:** stan trzyma się w pamięci przeglądarki (`localStorage`), a nie w adresie strony jak dziś. Inaczej twarde odświeżenie wczytałoby build z adresu.
  - **Twarde odświeżenie:** przeglądarka nie odróżnia go od F5, więc strona wyłapuje skróty klawiszowe i czyści stan przed przeładowaniem. Ograniczenie: Shift+klik w przycisk odświeżania przeglądarki tego nie złapie.
  - **Udostępnianie:** przycisk „Copy link” zapisuje oba setupy w linku. Otwarcie takiego linku wczytuje je zamiast zapisanego stanu.
- **Język strony:** angielski. Grafiki z danych PBE, tak jak dziś.

## 2. Układ strony

- **Dwie szerokie kolumny, A i B,** na całą szerokość strony. Każda to osobny setup: ten sam albo inny champion.
- **Pasek nad każdą kolumną:**
  - Clear all;
  - Clear items;
  - Clear runes;
  - Copy from A/B, czyli skopiowanie całego drugiego setupu, żeby zmienić tylko kilka rzeczy.
- **Pod setupami** jest sekcja obrażeń (pkt 4), wspólna dla obu kolumn.

## 3. Setup postaci (kolumna, od góry do dołu)

| # | Sekcja | Zawartość i uwagi |
|---|---|---|
| 1 | **Champion** | wybór championa z ikoną |
| 2 | **Level** | 1–18; 1–20 przy ukończonym queście Top (cap 20) |
| 3 | **Rangi umiejętności** | wydane punkty Q, W, E, R; walidacja: suma ≤ level, R tylko od 6/11/16, ranga ≤ (level+1)/2 |
| 4 | **Rola i quest** | Top / Jungle / Mid / Bot / Support plus checkbox „quest ukończony”. Wpływ na setup: Bot ma 7. slot na buty; Mid daje +8% bonusowego AD i AP oraz buty tier 3; Top podnosi cap levelu do 20; Jungle daje Primal Smite |
| 5 | **Itemy** | 6 slotów albo 7 (Bot z questem: buty w osobnym slocie). Wybór w okienku z filtrami statów jak w sklepie w grze (AD, AP, AH, AS, MS, on-hit, crit, armor, MR, HP, mana, lifesteal…). Obecny podział Legendary / Components / Basic / Boots zostaje |
| 6 | **Runy** | ikony drzew i run jak dziś, **plus Unsealed Spellbook** (dziś go brakuje); shardy |
| 6a | **Summonery** | dwa sloty; z Unsealed Spellbook lista dodatkowych unikalnych summonerów (`docs/UI_LISTS.md` pkt 4) |
| 7 | **Dodatkowe inputy** | trzy osobne pola: pod championem i rangami, pod itemami i pod runami. Każde pojawia się tylko wtedy, gdy coś w tej części potrzebuje danych, np. Soule Senny, stacki Q Nasusa, Dark Harvest, Tear, Manamune, Rod of Ages. Szkic listy: `docs/UI_LISTS.md` pkt 1 |
| 8 | **Staty** | domyślnie 8 podstawowych jak w panelu w grze: AD, AP, Armor, MR, AS, AH, Crit, MS. „Expand” pokazuje pełną tabelę z breakdownem (dzisiejszą). Przełącznik „Staty w walce (max stacki)” |
| 9 | **Misc** | Red i Blue buff; Aspect of the Dragon, Hand of Baron; smoki (stacki) i soule; eliksiry Iron, Wrath, Sorcery; Elixir of Force (tylko z Triple Tonic); minuta gry. Szkic: `docs/UI_LISTS.md` pkt 3 |
| 10 | **Wartości efektów** | „tooltipowe” wartości tylko rzeczy z setupu, np. obrażenia Spellblade, Electrocute, tarcza Eclipse, bonus AD ze Sterak's Gage, leczenie Moonstone, możliwa redukcja MR z Bloodletter's Curse, AP z many (Archangel's), AP z Blackfire Torch, staty z Jack of All Trades, efektywne MS z Celerity. Szkic listy: `docs/UI_LISTS.md` pkt 2 |
| 11 | **Umiejętności i atak** | pasywka, Q, W, E, R i basic attack: łączne obrażenia, cooldown, cast time, koszt many, zasięg. Bez warunkowych bonusów (np. bez AP z aktywnego Blackfire Torch) |

## 4. Sekcja obrażeń

**Cel i tryb są wspólne dla A i B (D1),** więc porównanie jest uczciwe. Rotacja (tryb 3) i lista priorytetów (tryb 1) są osobne dla każdej kolumny.

**Śmierć celu (D3):** przy 0 HP cel ginie i symulacja się kończy, we wszystkich trybach. Kto chce dłuższej walki, zwiększa HP celu. W custom input akcje po śmierci celu są wyszarzone.

**Start walki ze stackami:** opcja osobna dla każdej kolumny, z polem dla każdego efektu stanu walki (`docs/UI_LISTS.md` pkt 1.5). Domyślnie wyłączona: walka startuje jak w grze.

**Cel:**
- **Na start:** target dummy o dowolnych statach: HP, armor, MR, opcjonalnie bonusowe HP i tarcza (Shield: od startu do końca walki, przeciw wszystkim obrażeniom, bierze obrażenia po odporności; Serpent's Fang zadaje jej więcej). Item z drugim celem (Runaan's) dodaje kopię dummy, w którą trafiają tylko jego pociski z on-hitami; jej obrażenia są osobną linią pod podsumowaniem, poza sumami.
- **Później:**
  - champion z levelem, itemami i runami, liczony tym samym silnikiem statów;
  - presety przeciwników.

| # | Tryb | Jak działa | Wynik |
|---|---|---|---|
| 1 | **Naive sustained** | Użytkownik ustawia kolejność priorytetów z BA, Q, W, E, R. Może pominąć skille, których champion nie chce używać. Po każdej akcji symulator bierze pierwszą dostępną rzecz z listy. Skill na cooldownie jest niedostępny. BA jest zawsze dostępny, najwyżej czeka na timer ataku, więc **BA na liście blokuje wszystko, co jest pod nim** (D6). Trwa 30 s albo do śmierci celu. | łączne obrażenia, DPS, podział na źródła |
| 2 | **Naive burst** | Każdy champion ma gotowe kombo (rozpisuje użytkownik). Kombo jest wyświetlane i symulowane, a czas wynika z kombo. | obrażenia, czas, podział na źródła, czy cel ginie |
| 3 | **Custom input** | Pełna dowolność, wzorowana na symulatorze GW2 (pkt 4.1) | jak wyżej plus oś czasu |
| 4 | **Minion / Turret** *(później)* | Staty i skalowanie minionów i wież w czasie. Pytanie typu „czy E+Q zabija minion ranged na lvl 8 z tymi itemami?” | zabija / nie zabija, zapas HP |

### 4.1 Custom input (wzór: Twój symulator GW2, `Desktop/GW2`, czyli Kadenar/gw2-combat-simulator)

- **Paleta przycisków:**
  - Q, W, E, R, BA i Wait; klik dopisuje akcję na końcu rotacji;
  - skróty klawiszowe Q/W/E/R/A;
  - symulacja przelicza się po każdej zmianie.
- **Skill na cooldownie:** dopisuje się normalnie, a symulacja sama czeka, aż będzie gotowy, tak jak w GW2. Czekanie widać na osi czasu.
- **Modyfikatory jak w GW2:**
  - **Shift+klik:** akcja „w trakcie poprzedniej”, np. aktywka itemu albo przełączenie broni Jinx w czasie castu;
  - **Ctrl+klik:** przerwany cast, np. R Katariny po X sekundach.
- **Combat Start:** znacznik, od którego liczy się DPS. Akcje przed nim to przygotowanie, np. naładowanie Q Xeratha albo stacki.
- **Opcje akcji pokazują się tylko tam, gdzie są potrzebne** i mają wartość domyślną:
  - E Katariny: na sztylet albo na cel;
  - R Jinx: odległość;
  - Wait: czas w sekundach;
  - akcje specjalne kitu, np. podniesienie sztyletu;
  - aktywki itemów i summonery (Ignite itd.), dostępne od razu (D5).

  Silnik już je obsługuje.
- **Edycja:**
  - usuwanie pojedynczej akcji;
  - Shift+klik ✕ usuwa akcję i wszystko po niej;
  - przeciąganie w celu zmiany kolejności;
  - Undo, Redo, Clear.
- **Oś czasu:**
  - pasek w stylu Gantta: cast, windup, lot pocisku, trafienia;
  - ikony procków (Spellblade, Electrocute…) pod krokiem, który je wywołał;
  - pod osią pełny log trafień.
- **Tabela na krok:**
  - łączne obrażenia;
  - DPS;
  - średnio na użycie;
  - obrażenia na sekundę castu;
  - liczba użyć.
- **Zapis i import:**
  - rotacja należy do kolumny (A i B mają własne) i zapisuje się razem z setupem;
  - eksport i import rotacji do JSON.

### 4.2 Wyniki (wszystkie tryby)

- **Podsumowanie:** łączne obrażenia, DPS, czas.
- **Podział na źródła:** umiejętności, ataki, każdy item, runa i proc. Dwie liczby: bezpośrednio i marginalnie, czyli o ile spada wynik bez danego źródła.
- **Porównanie A i B** obok siebie, z różnicą.


### 4.3 Survivability, healing & shields (przełącznik „Show” przy trybie)

Te same miejsca co wyniki obrażeń, ale o przetrwaniu i leczeniu. Silnik: `engine/src/combat/survival.ts`, HP postaci w `sim.ts`.

- **Okno przetrwania:** czas walki danej kolumny (A i B osobno), od 0: w sustained do zabicia celu albo limitu czasu, w burst i custom do końca ostatniej akcji albo ostatnich obrażeń. **Pasek walki:** Grievous Wounds na Tobie i na sojuszniku; ataki celu (AS, 0 = stały strumień obrażeń, i szansa na kryt 175%): obrażenia fizyczne przychodzą wtedy jako ataki rozłożone równo od połowy odstępu, DPS to DPS celu przed naszymi itemami (Frozen Heart −20% AS, Randuin −30% obrażeń z krytów), Thornmail i Bramble Vest odbijają obrażenia za każdy atak (wiersz „Target's attacks: hits / reflected”), Plated Steelcaps (−10%) i Warden's Mail (−15, max 20% ataku) zmniejszają ataki po odpornościach (wiersz „Target's attacks reduced”); Knight's Vow na Tobie: sojusznik bierze 14% obrażeń fizycznych i magicznych przed odpornością (wiersz w tabeli) i leczy się za 12% Twoich obrażeń z walki.
- **Model:** cel zadaje stały DPS jednego typu (physical, magic, true) od początku walki do końca okna, w porcjach co 0,25 s. Silnik śledzi Twoje HP: tarcze chronią według kolejności wygasania (A67), leczenie kończy się na max HP (overheal), regeneracja HP działa, efekty niskiego HP i otrzymanych obrażeń działają (Lifeline przed ciosem przekraczającym próg, Overlord's, Immortal Path, Second Wind przez 8 s od ostatniego trafienia, Guardian, Gargoyle, buty z questu mid). Śmierć kończy walkę.
- **Tabela przetrwania** (kolumny physical / magic / true):
  - eHP (HP + resists) = HP / mnożnik obrażeń; gdy odporności się zmieniają (Aftershock): też średnio w walce (średnia z mnożnika 100/(100+armor) w czasie, nie z armoru);
  - max DPS „HP + resists” (z samych statów w czasie);
  - max DPS „+ healing, shields” (bisekcja: walka puszczana z tym DPS, aż zostaje ≥ 1 HP) i zysk w %;
  - „Damage survived” = max DPS × okno;
  - przy tym DPS: leczenie, które się liczyło, i overheal; tarcze zablokowane i dane.
- **Oś czasu „at the limit”:** wybór typu obrażeń, walka przy maksymalnym DPS: wiersze, które leczą albo dają tarcze (zielone kreski wg wielkości, niebieskie paski tarcz, jaśniejsze: na sojuszniku), linia HP i tarcz postaci.
- **Leczenie przy otrzymywaniu obrażeń** (Second Wind, Doran's Shield): nie ma go w „in full”; pod tabelą przypomnienie, ile dało przy maksymalnym DPS (HP/s) obok HPS reszty, zakres wg brakującego HP w Effect values.
- **Tarcze i bloki:** Bone Plating jako blok obrażeń w tabeli tarcz („given” = blok × trafienia).
- **Assume for the whole fight:** checkboxy w kolumnie walki dla warunków, których symulacja nie zna (Unflinching pod CC, Revitalize poniżej 40% HP), domyślnie wyłączone; widok „in-combat stats” pokazuje je włączone (opis przy checkboxie).
- **Healing on you by source:** „in full” (walka bez obrażeń, każde leczenie w całości: udział w lifesteal, omnivampie i regeneracji wg statu, dodatki z heal and shield power i healing received, Grievous Wounds na minusie), „at the limit” (co z tego przywróciło HP), „lost without it”; źródła leczące tylko przy otrzymywanych obrażeniach (Second Wind) mają „—” w „in full”.
- **Shields on you by source (at the limit):** dane i zablokowane.
- **Ally:** mnożniki Twoich leczeń i tarcz na sojuszniku, leczenie, tarcze i HPS z efektów, które go dotyczą (Locket, Redemption, Mikael's, Font of Life, Consonance z Diadem, Echoes of Helia, łańcuch Moonstone), oraz linia „Effects on the ally” (buffy itemów na sojuszniku, ile razy: Rapids, Sanctify, Dream Bubbles, Inspiring Speech, Going Sledding). Sojusznik nie dostaje obrażeń, więc leczenie liczy się w całości. W kolumnie walki, gdy build ma item reagujący na leczenie sojusznika, checkbox „Your abilities heal or shield an ally”: każde rzucenie Q/W/E/R liczy się jako leczenie sojusznika (bez kwoty); tarcza Aery wciąż czeka na kity enchanterów.
- **A vs B:** czas przetrwania (każda kolumna ma okno swojej walki), HP, eHP physical/magic, max DPS dla trzech typów, leczenie i HPS w całości, sojusznik; wykres „Healing done” / „Average HPS”.

## 5. Co trzeba dobudować

**Strona, zrobione 2026-12-10** (`engine/web/`, `npm run app`; pliki: `app.js` układ i zdarzenia, `state.js` stan, `model.js` połączenie z silnikiem, `setup.js` i `sheet.js` kolumna, `fight.js` i `rotation.js` sekcja obrażeń, `picker.js` sklep i wybór championa, `ui.js` pola +/− i karta podpowiedzi, `tips.js` treść podpowiedzi, `chart.js` wykres):
- **Stan (pkt 1):** `localStorage`; F5 zostawia, „Clear build” + F5 zostawia pustą stronę, Ctrl+Shift+R / Ctrl+F5 / Shift+F5 zachowuje ustawienia. „Copy link” zapisuje wszystko w linku (`#s=…`). Pierwsze otwarcie pokazuje przykład: Xerath (A) i Jinx (B).
- **Układ (pkt 2):** kolumny „Build A” (niebieska) i „Build B” (pomarańczowa) z pionowym paskiem VS między nimi; te same kolory w nagłówku strony i w sekcji obrażeń. Kolumny mają pasek Clear all / Clear items / Clear runes / Copy from; w kolumnie setup po lewej, staty i wartości po prawej (na węższym ekranie jedno pod drugim).
- **Setup (pkt 3):** champion z siatki ikon z wyszukiwarką (z kitem walki na górze), level (do 20 z questem Top), rangi z walidacją i „auto ranks”, rola + quest (Bot: buty przechodzą do osobnego slotu i tylko tam można je dodać; Mid: buty tier 2 zamieniają się w tier 3, odznaczenie przywraca tier 2), Runic Compass i Bounty of Worlds w sklepie, bez itemów ARAM (Guardian's), sklep z filtrami statów, runy ze Spellbookiem, dwa summonery + lista Spellbooka, dodatkowe inputy pod championem, itemami i runami (domyślnie max albo `uiDefault`, L2), Misc (minuta, buffy, smoki z limitem 4 i soulem, eliksir, Force z Triple Tonic, Cinders). Wszystkie pola liczbowe mają przyciski − i +.
- **Podpowiedzi po najechaniu:** item (w slocie i w sklepie), runa, summoner, umiejętność (ikony rang, tabela, paleta custom input): nazwa, cena, aktualne wartości i pełny opis przy statach kolumny.
- **Staty:** 8 jak w grze; kliknięcie w panel („▾ all stats”) rozwija wszystkie staty z breakdownem, przełącznik „in-combat stats (max stacks)” (pole `combatMax` w kontrolce, np. rakiety Jinx zostają wyłączone).
- **Wartości efektów:** tylko to, co dziś liczy setup, bez opisów (opis jest w podpowiedzi): staty z efektów (np. Deathcap „+74 AP”), obrażenia i cooldowny procków z kart (`engine/src/combat/display.ts`, np. Comet „81–162 magic, max od 750” i jego cooldown, BotRK zakres od pełnego HP celu do 5%), a bez karty liczby z tooltipu. Item, który daje same staty (Sorc Shoes), nie ma wiersza. Kropka na itemie = jego pasywka lub aktywka nie jest jeszcze zamodelowana.
- **Umiejętności i atak:** P, Q, W, E, R: liczby z tooltipu (obrażenia D4), CD po hascie, koszt, cast, zasięg; pełny opis w podpowiedzi; atak: AD, średnio z krytem, czas ataku, windup, zasięg.
- **Sekcja obrażeń (pkt 4):** wspólny cel (HP, bonus HP, armor, MR, dystans, kryt) i tryb; na kolumnę: start ze stackami (pole na każdy efekt walki), lista priorytetów (ikony Q/W/E/R/BA: przeciąganie, dwa kliknięcia = zamiana, ✕ i „Not used” do wyłączania; ostrzeżenie o BA), wybór kombo burst z „Edit as custom input”, custom input.
- **Custom input (pkt 4.1):** paleta Q/W/E/R/BA/Wait, akcje kitu (Katarina: Pick up dagger), aktywki itemów i summonery; przycisk jest szary z czasem do gotowości, gdy po ostatnim kroku umiejętność ma cooldown albo trwa timer ataku (kliknięcie i tak dodaje krok, postać czeka); na początku palety forma po ostatnim kroku (Jinx: Pow-Pow albo Fishbones z ikoną); skróty Q/W/E/R/A dla kolumny ostatnio klikniętej w sekcji obrażeń; Shift+klik „w trakcie poprzedniej” tylko dla akcji bez czasu castu (aktywki, summonery, `ui.instant` w kicie: Jinx Q i E, Katarina W), inaczej komunikat; Ctrl+klik tylko dla akcji z opcją `cut` (R Xeratha, R Katariny) otwiera okienko „po ilu trafieniach przerwać” z czasem castu każdej opcji (z próbnej symulacji); kroki pokazują „start → koniec (czas castu)” i czekanie (⏳ cooldown albo timer ataku); opcje kroku z `ui.params`, liczba trafionych celów; Combat Start; usuwanie, Shift+✕, przeciąganie, Undo/Redo/Clear, eksport i import JSON; kroki po śmierci celu wyszarzone. Które akcje są „instant” i co da się przerwać, ustalamy dalej przy przeglądzie każdej postaci.
- **Wyniki (pkt 4.2):** sekcja obrażeń idzie w kolejności: cel i tryb → wejście kolumn (priorytety, kombo, custom input) → wyniki kolumn → A vs B z wykresem (obrażenia narastająco albo średni DPS). Wyniki: podsumowanie; oś czasu z legendą: wiersz championa, wiersz „Form” dla postaci z formami (broń Jinx z ikoną), wiersz na każdą umiejętność, BA i aktywkę (pasek = czas castu, romb = akcja instant, kreski pomarańczowe = czekanie na cooldown, szare = na timer ataku), pod nimi „effects”: wiersz z ikoną na każdy item, runę i summoner, który zadał obrażenia albo zadziałał (BotRK, palenie Blackfire, Spellblade…); kreska = obrażenia w kolorze typu (krótka = tick DoT, pełna = wzmocniony tick Deathfire), mała kropka = stack albo zliczone trafienie (Electrocute 1/3, ładunek Graspa), duża kropka = max stacków albo efekt bez obrażeń, pasek = efekt aktywny (First Strike, Hail of Blades, odporności Aftershocka), zielona kreska = leczenie; na dole „stats”: każda stat postaci, która zmienia się w walce, i armor/MR celu po redukcjach mają swój wiersz z linią schodkową (zakres w nazwie wiersza, wartość i zmiana od startu po najechaniu); niezmienione armor/MR celu w jednej linii tekstu; podpowiedź po najechaniu w 2–3 krótkich liniach; tabela na akcję („Dmg / cast time”, „Cast time”, „Waited”); podział na źródła („lost without it”: ta sama walka bez itemu albo runy, obie porównane w tym samym czasie, do wcześniejszego z dwóch zabić celu, albo całe, gdy cel przeżywa; pokazane jako % DPS w sustained, % obrażeń w burst i custom); log trafień, ostrzeżenia.
- **Długość walki:** sustained liczy od pierwszej akcji do śmierci celu albo limitu czasu (DoT po nim się nie liczy); burst i custom liczą do ostatnich obrażeń, więc palenie Blackfire Torch tyka do końca, chyba że cel wcześniej zginie.

**Strona, uproszczenia do przejrzenia:**
- Oś czasu: czas zajęcia to jeden pasek (cast, ładowanie, kanał lub windup razem); lot pocisku widać tylko jako odstęp do trafienia.
- Wartości efektów: procent Deathcapa nie jest podany obok bonusu (sam bonus AP tak); wartości liczone ręcznie (Celerity, Jack of All Trades) jeszcze nie są pokazane.
- „Lost without it” przy itemach od %obecnego HP (BotRK): bez innego itemu cel ma więcej HP, więc BotRK zadaje więcej i część straty wraca; mała wartość dla itemu z dużymi statami bywa prawdziwa.
- Strona ma jeden cel; kombo burst Jinx ma w opisie 2 cele, ale tu trafia jeden.

**Silnik i dane, zrobione 2026-12-10:**
- **Koniec przy śmierci celu (D3):** walka kończy się, gdy ginie główny cel; martwy cel dodatkowy nie dostaje obrażeń.
- **Start walki ze stackami:** kontrolki stanu walki mają w kartach flagę `combat`, a walka startuje od ich wartości w `state`. Energized, Heartsteel i DMP mają przełącznik „naładowane” (domyślnie tak, Heartsteel nie: 3 s przy celu).
- **Karty Misc** (`effects/misc/`, `BuildInput.misc`): red i blue buff, smoki i soule, Elder, Baron, Infernal Cinders, eliksiry Iron, Sorcery, Wrath i Force. Liczby buffów pochodzą z wiki, bo w plikach gry ich nie ma. Tabele A58–A60 opisano w `verification/INTERACTIONS.md`. Eliksiry biorą liczby z danych.
- **Questy ról** (`BuildInput.quest`): Mid +8% bonusowego AD i AP i buty tier 3, Top level 19–20 (skalowanie trwa dalej, o ile formuła go nie ogranicza, A61), Bot 7. slot na buty, Jungle: pet w pełni wyrośnięty (Scorchclaw's Slash, Mosstomper's Courage) i Primal Smite na championa. Support nie zmienia arkusza (Runic Compass i Bounty of Worlds są w sklepie).
- **Summonery:** liczby z plików gry (`shared.cdtb.bin.json` → `data/normalized/pbe/summoners.json`), tooltipy liczone jak skille. W walce działają Ignite (obrażenia) i Exhaust (CC); w timeline: `{"do": "active", "summoner": 14}`.
- **Unsealed Spellbook** dopisany przy normalizacji jako 4. keystone Inspiration.
- **Tryb 1 (sustained):** `runSustained` w `engine/src/combat/modes.ts`, scenariusz z polem `priority`.
- **Tryb 2 (burst):** presety w `presets/burst/<Champion>.json`, scenariusz z polem `burst`. Na razie są tam trzy kombo przeniesione ze scenariuszy; czekają na Twoje.

**Silnik i dane, zostaje:**

| Brakuje | Po co | Uwagi |
|---|---|---|
| Wartości pochodne | pkt 3, wiersz 10 | Celerity, Jack of All Trades i inne liczby spoza tooltipów |
| Cel-champion | cel z buildem | silnik statów już to umie, brakuje tylko UI |
| Miniony i wieże w czasie | tryb 4 | dane są w `sr_classic_pbe.json` i w mechanics |
| Pozostali championowie | dziś kity mają tylko Xerath, Jinx i Katarina | inni mają tylko ataki i aktywki; UI musi to jasno pokazać |

## 6. Decyzje (2026-12-10)

| # | Temat | Decyzja |
|---|---|---|
| D1 | Cel i tryb | wspólne dla A i B; rotacja i priorytety osobne dla każdej kolumny |
| D2 | Domyślne wartości dodatkowych inputów | maksymalne stacki. Efekty bez maksimum (np. Dark Harvest) potrzebują osobnej wartości domyślnej, do ustalenia przy przeglądzie listy inputów |
| D3 | Śmierć celu | przy 0 HP cel ginie i symulacja się kończy; dłuższa walka = więcej HP celu |
| D4 | Obrażenia w statach umiejętności | tooltipowe, surowe: przed odpornościami, lethality i penetracją |
| D5 | Aktywki i summonery | dostępne od razu w custom input i burst |
| D6 | BA w trybie sustained | priorytet dosłowny: BA blokuje wszystko pod sobą. Champion, który nie chce używać skilla, po prostu nie ma go na liście |
