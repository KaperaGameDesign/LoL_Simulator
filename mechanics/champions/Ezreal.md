# Ezreal

[Kit](../../engine/src/combat/kits/Ezreal.ts) · [Pasywka](../../effects/champions/Ezreal.json) · [Rotacje](../../presets/burst/Ezreal.json) · [Testy](../../engine/tests/ezreal.test.ts) · [Pomiary i pytania](../../verification/CHAMPION_TESTS.md#ezreal)

Podstawą są [lokalne dane PBE 17.1.8460050](../../data/normalized/pbe/champions/Ezreal.json). [Wiki Ezreala](https://wiki.leagueoflegends.com/en-us/Ezreal) uzupełnia reguły trafień, dystans blinka i moment ustalania pozycji pocisków. Współczynniki W i R pochodzą z PBE. Do przeglądu użyj `npm run kit -- Ezreal` w folderze `engine`.

| Umiejętność | Reguła symulacji |
|---|---|
| P · Rising Spell Force | +10% bonus AS za każdy trafiony cel, maks. 5 stacków. Wspólny czas 6 s od ostatniego trafienia. Można rozpocząć walkę ze stackami. |
| Q · Mystic Shot | 20–120 + 130% całkowitego AD + 40% AP, fizyczne. Zasięg 1200, cast 0,25 s, prędkość 2000. Trafienie obniża pozostałe CD Q/W/E/R o 1,5 s, najwyżej do zera. |
| W · Essence Flux | Zasięg 1200, cast 0,25 s, prędkość 1700. Znak trwa 4 s od trafienia. Detonacja zadaje 80–300 + 115% bonus AD + 100% AP obrażeń magicznych. |
| E · Arcane Shift | Po 0,25 s blink do 475. Z nowej pozycji pocisk o prędkości 2000 wybiera cel w promieniu 750, preferując oznaczony. 80–280 + 60% bonus AD + 75% AP obrażeń magicznych. |
| R · Trueshot Barrage | 1 s castu, prędkość 2000, początek lotu w pozycji z początku castu. Na każdy trafiony cel 350/600/850 + 110% bonus AD + 120% AP obrażeń magicznych. Miniony i zwykłe potwory korzystają z odrębnej formuły PBE. |

## Interakcje

- Q ma tagi BasicAttack i ActiveSpell. On-attack i on-hit wywołuje przy trafieniu. Bazowe obrażenia Q korzystają z life stealu, nie krytują. [EZ1 i EZ2](../../engine/tests/pbe-ezreal.test.ts) sprawdzają Guinsoo, Phantom Hit, Recurve Bow i pasywkę. Testy obejmują też Spellblade, PTA, pojedynczy Shock Muramany i Luden. Przy Navori najpierw liczymy procentowe skrócenie z on-attack, potem płaskie 1,5 s. To założenie o kolejności.
- [Runaan](https://wiki.leagueoflegends.com/en-us/Runaan%27s_Hurricane) może wystrzelić bolty z Q. Bolty nakładają on-hit na swoje cele. Nie dodają kolejnych stacków Conquerora.
- W przykleja się do championa lub epickiego potwora. Aplikacja to zdarzenie Proc o zerowych obrażeniach. Uruchamia walkę i może uruchomić np. Elixir of Sorcery. Detonacja jest osobnym trafieniem W. AA zużywa znak bez zwrotu many. Q, E lub R zwracają koszt umiejętności detonującej i 60 many, z limitem do maksymalnej many. Pociski sprawdzają znak w chwili trafienia. Znak ma własne ID rzutu, cel i czas wygaśnięcia.
- E wyzwala mechaniki blinka, w tym Sudden Impact. Dystans ładuje Energized przez wspólny mechanizm ruchu, przyjęty na podstawie pomiarów Flasha. Brak celu po blinku oznacza brak pocisku. Koszt i CD pozostają.
- R trafia wybraną liczbę przeciwników jednym castem. Każdy trafiony przeciwnik daje stack P. W scenariuszach JSON `champion: false` oznacza zwykłego potwora lub miniona, a `epic: true` epickiego potwora.

## Ustawienia i ograniczenia

Domyślne Sustained używa R → Q → W → E → AA. Domyślny Burst to R → E → W → Q → AA. W Custom opcja `miss` dla Q/W/R zużywa zasoby i aktywuje efekty castu bez trafienia. Dla W parametr `targetIndex` wybiera cel 1–5. E przyjmuje `blink` od 0 do 475 i `away` dla skoku w tył. Przedni blink zatrzymuje się najdalej na celu. R korzysta z `targets`. W trybie Legacy dystans jest stały.

Przeciwnicy stoją w grupie w tej samej odległości. W razie remisu E używa kolejności celów. Symulacja pomija teren, zasłanianie celu przez miniony, widoczność, budowle i promienie kolizji.

[EZ3 i EZ4](../../verification/CHAMPION_TESTS.md#wyniki-ez3-i-ez4) potwierdzają jeden stack pasywki przy trafieniu W, zero dodatkowych przy detonacji i skuteczne natychmiastowe W → E również z maksymalnego zasięgu W. Preset W E AA Q R nie wymaga pauzy.

Sam iloraz dystansu i prędkości pocisku odwracał kolejność trafień przy pełnym blinku do przodu. Jeśli W jest w locie na ten sam cel, przyjmujemy czas trafienia E równy późniejszej z dwóch chwil wyliczonych dla W i E. Przy remisie kolejka obsługuje W jako pierwsze. To przybliżenie kolejności, bez pomiaru różnicy w milisekundach. Nie zmieniamy czasu blinka, CD ani wyboru celu. W locie znak nie daje jeszcze priorytetu E. Pudło W i W na innym celu nie wpływają na czas E.
