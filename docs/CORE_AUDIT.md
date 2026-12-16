# Audyt rdzenia silnika: klasyfikacja obrażeń, wyzwalacze, CC (2026-12-10)

Pytanie: czy silnik opisuje interakcje porządnie (ogólne kategorie + wyjątki jako dane), czy listami zrobionymi pod konkretne przypadki? I czy rdzeń uniesie coś w rodzaju „Nuclear Fusion Volibear”?

## Stan (2026-12-10): kroki 1–5 zrobione

- **Krok 1, tagi Riotu.**
  - Silnik i karty używają tagów Riotu (`DAMAGE_TAGS`) i nazwanych klas (`DAMAGE_CLASSES`: `ability`, `championAbility`, `basic`, `attackOrAbility`, `nonProc`). Opis: `effects/README.md`.
  - Slot to pole obrażenia, nie tag (Malignance, Axiom: `{"slot": "R"}`). Drugi on-hit z Rageblade rozpoznaje warunek `{"repeat": …}`, nie tag.
  - Wyniki scenariuszy się nie zmieniły. Według wiki zmieniły się dwie reakcje, obie ✔ w grze (aktywka Gunblade):
    - Muramana i Horizon Focus nie reagują na aktywki itemów (tylko umiejętności championa);
    - Cheap Shot i Dark Harvest reagują na aktywkę Gunblade (obrażenia nie-proc).
- **Krok 2, łańcuch przyczyn.**
  - Każde obrażenie i wyzwalacz zna łańcuch źródeł (`DamageEvent.cause`). Źródło nigdy nie reaguje na łańcuch, w którym już jest, więc pętle są niemożliwe z konstrukcji. Łańcuch dłuższy niż `MAX_CHAIN` (8) zatrzymuje symulację błędem.
  - Ogólnej reguły Riotu „Proc sam się ogranicza” **nie** przyjęliśmy, bo testy jej przeczą: ticki Liandry i obrażenia First Strike (oba Proc) odpalają Riftmaker.
  - First Strike nie bierze % z Riftmakera (✔ I5b). To wyjątek w karcie: `{"notCausedBy": "item:4633"}`. Tag `percentOfDamage` usunięty.
- **Krok 3, typy CC.**
  - Na celu są wpisy CC z typem, czasem i instancją. Jest zdarzenie `cc`, grupy `immobilize` i `impair`, warunki `cc`, `targetHasCC` i `appliesCC`. Reguła tej samej instancji w tym samym ticku działa dla wszystkich kart.
  - W Xeratha nakłada slow, więc kolejne trafienia po W odpalają Cheap Shot. Tag `immobilizing` usunięty.
- **Krok 4, wiele celów.**
  - Scenariusz może mieć listę `targets`. Każdy cel ma własne HP, CC, stacki na celu (debuffy), DoT-y i licznik Stormsurge. Raport pokazuje obrażenia na każdym celu.
  - Umiejętności obszarowe Xeratha mają parametr `targets`, czyli w ile celów trafiają.
  - Liczniki i cooldowny „na cel” są w kartach: Electrocute, Press the Attack, Eclipse (`perTarget`) i Heartsteel (`cooldownPerTarget`).
  - Jeden cel jest domyślny, więc dotychczasowe wyniki się nie zmieniają.
- **Krok 5, klasyfikacja w kitach.**
  - Kit deklaruje każde trafienie w `hits`: typ obrażeń, tagi, CC, `onHit`, `onAttack`, źródło. Kod kitu woła tylko `sim.hit(id, …)`. Opis jest w `effects/README.md`.
  - Xerath: Q, W, R to obrażenia obszarowe (AOE), E to obrażenia z umiejętności. Wszystkie są magiczne (📖 wiki); W nakłada slow, E stuna.
  - Umiejętność może nakładać on-hity i efekty przy ataku, np. Volibear W: obrażenia z ataku oznaczone też jako umiejętność. Test na kicie testowym pokazuje BotRK przy każdym W, Liandry i Krakena liczącego W jako ataki.
- **Dalej:**
  - kity Jinx i Katarina;
  - łańcuchy i skoki na inne cele w kartach (Statikk, Lightning Claws).

## Werdykt

**Szkielet jest dobry, słownik nie.**

- **Dobrze:**
  - W kodzie nie ma list interakcji „item A × item B”. Silnik ogłasza zdarzenia (cast, attack, hit, damage, immobilize, active, energized), a karty itemów i run reagują na nie warunkami.
  - Wyjątki z testów siedzą w kartach jako dane, z notatką i źródłem.
  - Każde obrażenie ma przypisane źródło i instancję (atak, cast, drugi on-hit), więc da się liczyć „osobne trafienia”.
- **Źle:** tagi obrażeń wymyślaliśmy po drodze, test po teście: `ability`, `attack`, `proc`, `dot`, `aoe`, `onHit`, `active`, `repeat`, `immobilizing`, `percentOfDamage`. Riot ma własny, udokumentowany system tagów i nasze tagi rozjeżdżają się z nim w kilku miejscach. Stąd łaty:
  - Shojin ma `notTag: proc`, choć prawdziwa reguła to „tylko obrażenia z umiejętności championa, nie z itemów”;
  - drugi on-hit z Rageblade ma tag `attack`, choć nie jest obrażeniem z ataku;
  - Electrocute miał ręczną listę `[attack, ability, active]`;
  - `percentOfDamage` istnieje tylko po to, żeby zatrzymać pętlę First Strike ⇄ Riftmaker.
- **Brakuje w rdzeniu:**
  - typów CC: znamy tylko unieruchomienie;
  - wielu celów;
  - ogólnej ochrony przed kaskadami;
  - opisu obrażeń championów według modelu Riotu.

  Każda z tych rzeczy będzie bolała coraz bardziej z każdym nowym kitem, więc warto je zrobić **przed** Katariną i Jinx.

## Jak to robi Riot (wiki: Damage, Ability effects)

Każda instancja obrażeń ma **typ** (physical / magic / true), dowolną kombinację **tagów** i **właściwości**.

**Tagi:**

| Tag Riotu | Co znaczy |
|---|---|
| BasicAttack | obrażenia ataku, także wzmocnione ataki i umiejętności działające jak atak |
| ActiveSpell | aktywnie użyte umiejętności championów i itemów; zawsze wyzwala „efekty umiejętności” |
| AOE | obszar albo kilka celów |
| Periodic | DoT i powtarzane trafienia |
| Proc | efekty wtórne (on-hit, efekty itemów). Proc **sam się ogranicza**: nie wywołuje dalszego łańcucha efektów |
| Item | obrażenia spoza championa (itemy, czary przywoływacza). Efekty „od umiejętności championa” je pomijają |
| OnHit | wszystkie efekty on-hit, żeby Rageblade itp. mogły je powtarzać |
| Pet, Indirect | obrażenia od przywołanych jednostek; obrażenia „nie od gracza” |

**Właściwości:**
- `TriggerOnHitEvents`: obrażenie nakłada on-hity;
- `ApplyLifesteal`;
- `ApplyDamageModifier`: wzmocnienia działają albo nie;
- `TriggerDamageEvents`;
- `ApplyCritical`.

**Efekty umiejętności** (wiki: Ability effects) mają dwie klasy:
- **Od obrażeń z dowolnej umiejętności:** Blackfire, Liandry, Luden's, Rylai, Zaz'Zak, kometa, Cheap Shot, Dark Harvest, Deathfire, Scorch.
- **Tylko od umiejętności championa:** Actualizer, Bastionbreaker, Horizon Focus, Malignance, Muramana, Shojin.

Twoje testy I1b potwierdzają ten podział: Gunblade odpala Luden's, a Shojina nie. Jest jeden wyjątek: wiki zalicza Bastionbreaker do drugiej klasy, a w grze odpalił go Gunblade. Takie rzeczy zapisujemy jako wyjątek w danych.

**Wiki wylicza też „nietypowe” tagi**, czyli Riotowy odpowiednik naszych wyjątków. Kilka tłumaczy wyniki, które już mamy:
- **Aftershock:** Proc + ActiveSpell. Dlatego odświeża Liandry (I2), a Cheap Shot (tylko nie-proc) na niego nie reaguje.
- **Heartsteel, Kraken Slayer:** Item + BasicAttack.
- **Luden's Echo:** Proc bez AOE.
- **Volibear, łańcuch Lightning Claws:** Proc bez AOE.
- **Katarina R:** zawsze AOE i Periodic.

## Nasze tagi a tagi Riotu

| Nasz tag | Riot | Problem |
|---|---|---|
| `ability` | ActiveSpell | Brak rozróżnienia championa i itemu (Riot: Item). Stąd łata `notTag: proc` w Shojin i Manaflow. |
| `attack` | BasicAttack | Nadajemy go też drugiemu on-hitowi z Rageblade, a to OnHit + Proc. |
| `proc` | Proc | Każde obrażenie z karty dostaje `proc`, a Riot ma tu Item, Proc albo oba. |
| `active` | ActiveSpell + Item | Naszego taga nie ma u Riotu; aktywka to po prostu ActiveSpell + Item. |
| `dot`, `aoe`, `onHit` | Periodic, AOE, OnHit | Zgodne. Brakuje tylko wyjątków z wiki (np. DoT bez Periodic). |
| `ultimate` | (slot) | Informacja o slocie, nie tag obrażeń. Ma to sens, ale powinno być polem, nie tagiem. |
| `immobilizing` | (CC) | Informacja o CC na trafieniu. Powinna przychodzić ze zdarzeniem CC, nie jako tag. |
| `repeat` | (nasz mechanizm) | Teraz jest polem `attack` wyzwalacza plus tagiem. Wystarczy pole. |
| `percentOfDamage` | (brak) | Łata na pętlę. Zastąpi ją ogólna ochrona przed kaskadami (niżej). |

Nie mamy właściwości. On-hity nakłada tylko zwykły atak (wyzwalacz `hit`). Umiejętność, która nakłada on-hity i efekty „przy ataku” (Volibear W, Katarina), nie ma na to haka.

## Luki w rdzeniu

1. **CC to jedna flaga „unieruchomiony”.**
   - Wiki ma typy CC: stun, root, airborne, charm, fear, taunt, sleep, suppression, slow, silence, blind, disarm, ground, nearsight, polymorph, cripple… Ma też grupy:
     - unieruchomienie: dla Mandate i Aftershock;
     - „upośledzenie”: dla Cheap Shot, cripple się nie liczy.
   - Do tego reguła tej samej instancji castu: obrażenie i CC z jednego castu w jednym ticku nie odpalają Cheap Shot.
   - Już dziś tracimy przez to slow ze środka W Xeratha, który według wiki powinien odpalać Cheap Shot na kolejnych trafieniach.
2. **Jeden cel.**
   - Liczymy na jednym celu łańcuchy Statikk, Lightning Claws Volibeara, AoE, Electrocute i Liandry osobno na każdym celu, a także cooldowny „na cel” (Heartsteel `PerTargetCooldown`).
   - Stan na celu (stacki, znaczniki, DoT-y) i stan u gracza są dziś wymieszane.
3. **Kaskady.**
   - Działa tylko zasada „efekt nie reaguje na własne obrażenia”.
   - Pętla First Strike ⇄ Riftmaker przeszła przez wszystkie testy i wyszła dopiero przy liczeniu I5.
   - Riot ma regułę „Proc sam się ogranicza” i wyjątki od niej. Silnik powinien znać łańcuch przyczyn każdego obrażenia: kto wywołał kogo.
   - Do tego twardy limit długości łańcucha: jego przekroczenie to błąd w teście, nie cicha pętla.
4. **Klasyfikacja obrażeń championów jest w kodzie kitu.**
   - Kit Xeratha sam dokleja tagi.
   - Wiki ma dziś przy każdej umiejętności „Damage classification” (typ, podtyp, odporność na spell shield) i opisuje ją w Notes. Na przykład Volibear W to obrażenia z ataku, oznaczone też jako umiejętność; nakłada on-hit i efekty przy ataku.
   - Kit powinien deklarować to jak karta, w danych.

## Nuclear Fusion Volibear jako test rdzenia

Filmu nie obejrzę, a opisy, które znalazłem, mówią tylko tyle:
- to AP Volibear z Gunblade i Statikk Shiv;
- jeden atak potrafi wypuścić ok. 25 piorunów („reakcja łańcuchowa”).

Dokładnego mechanizmu nie potwierdziłem. Jeśli go znasz z filmu, opisz go, to dopiszę go tutaj jako przypadek testowy.

Z wiki wiadomo, czego taki build wymaga od silnika:
- **Lightning Claws:** proc magiczny na trafieniu, skacze do 4 kolejnych celów w promieniu 450, każdy skok to osobna instancja. Volibear W i wzmocniony atak z Q to obrażenia z ataku z tagiem umiejętności; W nakłada on-hity i efekty przy ataku.
- **Silnik musi umieć:**
  - wiele celów z osobnym stanem;
  - skoki łańcucha jako osobne instancje z własnymi tagami;
  - umiejętności nakładające on-hity i efekty przy ataku;
  - tagi zgodne z Riotem, bo odpowiedź na pytanie „czy piorun z łańcucha odpala Statikk albo Gunblade” zależy od tego, czy jest Proc, ActiveSpell czy Item;
  - dokładną ochronę przed kaskadami, bo łańcuch ma się rozejść tak szeroko jak w grze, ani mniej, ani w nieskończoność.

## Proponowana kolejność

| # | Zmiana | Zakres | Ryzyko |
|---|---|---|---|
| 1 ✔ | **Tagi Riotu** w miejsce naszych: BasicAttack, ActiveSpell, AOE, Periodic, Proc, Item, OnHit, Pet. Nazwane filtry w jednym miejscu (np. „obrażenia umiejętności”, „umiejętności championa”, „nie-proc”) zamiast list w kartach. Wyjątki z wiki i z testów zostają w kartach. Slot (`ultimate`) i drugi on-hit jako pola, nie tagi. | `effects.ts`, `procs.ts`, `sim.ts`, skrypty, ~30 kart (mechanicznie) | małe: 309 testów pilnuje, czy wynik się nie zmienia |
| 2 ✔ | **Łańcuch przyczyn** przy każdym obrażeniu i wyzwalaczu, reguła Proc z wyjątkami, limit długości. Usunięcie `percentOfDamage`. | `procs.ts`, `sim.ts` | małe |
| 3 ✔ | **Typy CC** na celu, zdarzenie `cc` z typem i instancją, warunki w kartach („cel ma CC z grupy X”), reguła tej samej instancji. Slow z W Xeratha. | `sim.ts`, Cheap Shot, Mandate, Aftershock, kit Xeratha | średnie |
| 4 ✔ | **Wiele celów:** lista celów i stan na celu, domyślnie jeden cel, więc dzisiejsze wyniki się nie zmieniają. Łańcuchy i AoE dopiero na tym. | `sim.ts`, `procs.ts`, `damage.ts` | największe: najlepiej zrobić je teraz, zanim powstaną kolejne kity |
| 5 ✔ | **Kity deklarują klasyfikację** każdej umiejętności (tagi, właściwości, nakładanie on-hitów, CC) na podstawie „Damage classification” z wiki. | kity, opis w `effects/README.md` | małe, gdy 1–4 są gotowe |

Punkty 1–2 to porządki bez zmiany wyników. Punkty 3–4 to nowe możliwości. Po nich kity Katariny i Jinx (AoE, on-hit z umiejętności, rakiety Jinx) wchodzą bez przerabiania silnika.
