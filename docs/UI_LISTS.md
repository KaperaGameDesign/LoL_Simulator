# Listy do UI: dodatkowe inputy, wartości efektów, Misc

> **Status:** decyzje L1–L4 podjęte (2026-12-10); pozycje w tabelach można dalej wycinać i dopisywać. Uzupełnia `docs/UI_PLAN.md` (pkt 3, wiersze 7, 9 i 10). Źródło: wszystkie karty w `effects/` (124) plus itemy i runy bez kart z danych PBE 27.1.
> Oznaczenia: **karta** = karta już jest; **brak karty** = trzeba ją dopisać; ⚠ = niepewna liczba albo konflikt źródeł.

---

## 0. Dwa rodzaje stanu

Karty mają dziś 39 kontrolek. Dzielą się na dwie grupy:

| Rodzaj | Przykłady | Gdzie w UI |
|---|---|---|
| **Stan gry:** to, co postać zebrała przed walką | Tear, Mejai, Dark Harvest, Legend, stacki Q Nasusa | **dodatkowe inputy** (pkt 1), domyślnie max (D2) |
| **Stan walki:** to, co buduje się w trakcie walki | Conqueror, Lethal Tempo, Rageblade, Hail of Blades, Rev'd up Jinx | **nie są inputami setupu**: symulacja buduje je sama (pkt 1.4), chyba że ustawisz start walki (pkt 1.5) |

**Staty w walce (L1):** przełącznik na kolumnę, „Staty w walce (max stacki)”. Wyłączony: staty przed walką (stan walki = 0). Włączony: staty z pełnymi stackami walki, np. AS z Lethal Tempo.

---

## 1. Dodatkowe inputy (stan gry)

Pole pod daną częścią setupu pojawia się tylko wtedy, gdy coś z tej części jest w setupie.

### 1.1 Pod championem

| Champion | Input | Uwagi |
|---|---|---|
| Xerath, Jinx, Katarina | brak | wszystko, co mają, to stan walki |
| *na później* | Senna (Soule), Nasus (stacki Q), Veigar (Phenomenal Evil), Thresh (Soule), Sion (HP z pasywki W), Cho'Gath (Feast), Swain (Soul Fragments), Kindred (Marks), Bard (Chimes), Smolder (stacki Q) | dojdą razem z kitami |

### 1.2 Pod itemami

| Item | Input | Zakres | Domyślnie | Stan |
|---|---|---|---|---|
| Tear of the Goddess | naładowana mana | 0–360 | 360 | brak karty |
| Archangel's Staff, Manamune, Winter's Approach, Whispering Circlet | naładowana mana | 0–360 | 0 | karta; przy 360 item zamienia się w slocie na Seraph's Embrace / Muramana / Fimbulwinter / Diadem of Songs; wybranie itemu w slot zaczyna od 0 (decyzja 2026-12-12); ładunek nie rośnie w walce |
| Dark Seal | Glory | 0–10 | 10 | brak karty |
| Mejai's Soulstealer | Glory | 0–25 | 25 | karta |
| Rod of Ages | stacki Timeless (1 na minutę) | 0–10 | 10 | karta; przy 10 daje +1 poziom (do limitu), przy polu poziomu znacznik „+1 Rod of Ages” (2026-12-12) |
| Yun Tal Wildarrows | zdobyty kryt (Practice Makes Lethal) | 0–max | max | karta |
| Heartsteel | max HP z procków | bez limitu | 0 (L2) | karta: pole „max HP z procków” plus HP z procków w walce |
| Hubris | posągi (zabójstwa) | bez limitu | 0 (L2) | karta |
| Hubris | „po zabójstwie” (90 s) | wł./wył. | wł. | karta |
| Blackfire Torch | inne płonące cele (championy, duże potwory) | bez limitu | 0 | karta; cel walki dochodzi sam, gdy płonie |

Pominięte: Cull (tylko złoto). Force of Nature, Endless Hunger i Gravescourge mają stany walki, nie gry.

### 1.3 Pod runami

| Runa | Input | Zakres | Domyślnie | Stan |
|---|---|---|---|---|
| Dark Harvest | Soule | bez limitu | 10 (L2) | karta |
| Legend: Alacrity / Haste / Bloodline | stacki Legend | 0–max | max | karta |
| Relentless / Ultimate Hunter | Bounty Hunter | 0–5 | 5 | karta |
| Grasp of the Undying | zdobyte HP | bez limitu | 0 (L2) | karta |
| Overgrowth | wchłonięte jednostki | 0–120+ | 120 (próg bonusu % HP) | karta |
| Biscuit Delivery | zjedzone biszkopty | 0–max | max | karta |
| Manaflow Band | zdobyta mana | 0–max | max | karta |
| Magical Footwear | darmowe buty | wł./wył. | wł. | karta |
| Grisly Mementos | mementa | 0–18 | 18 | brak karty; daje tylko haste trinketu, więc dla obrażeń nic |
| Unsealed Spellbook | dodatkowe summonery (lista wyboru, pkt 4) | 0–? | brak | w walce nic nie robi. **Nie ma go w plikach PBE 27.1** (dev Riotu: usunięty przez pomyłkę, wróci; `season-2027.md`); dodam go ręcznie jako 4. keystone Inspiration |
| Absolute Focus | HP powyżej 70% | wł./wył. | wł. | karta |
| Waterwalking | w rzece | wł./wył. | wył. | karta |

**Z minuty gry (Misc), bez osobnego inputu:** Gathering Storm (brak karty, wzór ⚠), Conditioning (od 12. minuty, brak karty), Biscuit Delivery (maksimum zależy od minuty).
**Z setupu, bez inputu:** Transcendence (level), Jack of All Trades (liczba statów z itemów), Triple Tonic (eliksiry według levelu, patrz Misc).
**Bez wpływu na obrażenia i staty, pominięte:** Cash Back, nagrody Kleptomancy, First Strike (złoto), Treasure Hunter, Deep Ward, Sixth Sense.

### 1.4 Stan walki (nie inputy; symulacja buduje sam)

- **Runy:** Conqueror, Lethal Tempo, Hail of Blades, Titanborn, Unflinching.
- **Itemy:** Rageblade, Terminus (Light/Dark), Rite of Ruin, Blackfire Torch (palące się cele), Lich Bane (wzmocnienie AS), Experimental Hexplate i Fiendhunter Bolts (po R), Voltaic Cyclosword (po Energized), Jak'Sho (po 5 s walki), Yun Tal (po ataku w championa).
- **Jinx:** Get Excited!, Rev'd up, rakiety.

### 1.5 Start walki z nastackowanymi efektami

- **Opcja w sekcji obrażeń**, osobna dla każdej kolumny: „Start walki ze stackami”. Domyślnie wyłączona, wtedy walka zaczyna się jak w grze, od zera.
- **Po włączeniu:** każdy efekt ze stanem walki z pkt 1.4, który jest w setupie, dostaje własne pole z wartością startową, np. Conqueror 12, Rageblade 4, rakiety Jinx wł. Domyślnie pole jest na max.
- **Ładunki przed walką** (Energized, Heartsteel, Dead Man's Plate: pełne Momentum to +20 MS do pierwszego trafienia) też dostają tu pola. Bez tej opcji Energized i Dead Man's Plate startują naładowane, bo zwykle tak jest w grze. Heartsteel startuje nienaładowany: pierwszy proc dopiero po 3 s przy celu (decyzja z 2026-12-11). Opcja zmienia każdy z nich.

---

## 2. Wartości efektów („tooltipowe”)

**Skąd liczby:**
1. **Automatycznie z tooltipów.** Generator tooltipów już liczy każdy wzór itemu i runy (np. tarcza Eclipse = 150 + 40% bonus AD). UI podstawia aktualne staty z kolumny.
2. **Z kart.** Bonusy warunkowe i konwersje, które są już w breakdownie statów, np. AP z many (Archangel's), AP z Blackfire Torch na płonący cel.
3. **Ręcznie, dla kilku efektów:** wartości pochodne, których nie ma w żadnym wzorze, np. efektywne MS z Celerity.

**Format:** pod itemami i runami krótka lista „Efekt: wartość”, np. `Spellblade: 186 physical`, `Eclipse shield: 214`. Bez obrażeń po odpornościach (D4).

| Grupa | Itemy / runy | Co pokazać |
|---|---|---|
| Spellblade | Sheen, Trinity Force, Lich Bane, Iceborn Gauntlet, Essence Reaver, Bloodsong, Dusk and Dawn | obrażenia procka (typ) |
| On-hit | Recurve Bow, Nashor's Tooth, Wit's End, BotRK (% HP celu), Kraken Slayer (co 3. atak), Rageblade (Phantom hit), Titanic Hydra, Terminus, Hullbreaker | obrażenia na trafienie |
| Energized | Statikk Shiv, Rapid Firecannon, Stormrazor, Voltaic Cyclosword | obrażenia procka |
| Procki od skilli | Luden's, Liandry's (na tick i łącznie), Blackfire (Baleful Blaze), Malignance (Hatefog), Shojin, Stormsurge, Hextech Alternator, Scout's Slingshot, Horizon Focus | obrażenia, % wzmocnienia |
| Aktywki | Hextech Gunblade, Rocketbelt, Stridebreaker, Ravenous / Profane Hydra | obrażenia, cooldown |
| Tarcze i leczenie *(pokaz, silnik nie liczy)* | Eclipse, Sterak's Gage, Seraph's, Fimbulwinter, Bloodthirster, Immortal Shieldbow, Maw of Malmortius, Rite of Ruin, Moonstone, Unending Despair | wartość tarczy / leczenia |
| Bonusy warunkowe | Sterak's (bonus AD), Blackfire (AP na 1 i 5 celów), Bloodletter's Curse (redukcja MR), Hexplate (AS po R), Hubris (AD), Black Cleaver (redukcja armora na max), Abyssal Mask (wzmocnienie) | wartość przy pełnym warunku |
| Konwersje | Archangel's / Manamune / Winter's Approach (z many), Overlord's (AD z HP), Atma's (kryt z HP), Riftmaker (AP z HP), Warmog's, Dawncore, Sword of Blossoming Dawn | ile daje konwersja (jest też w breakdownie) |
| Keystone'y | Electrocute, Arcane Comet, Summon Aery, Dark Harvest, Press the Attack, Conqueror, Lethal Tempo, Hail of Blades, First Strike, Grasp, Aftershock, Deathfire Touch, Titanborn | obrażenia lub bonus przy max stackach, cooldown |
| Drobne runy | Scorch, Cheap Shot, Coup de Grace, Cut Down, Last Stand, Absolute Focus, Gathering Storm | obrażenia lub % |
| Pochodne (ręcznie) | Celerity (ile MS efektywnie daje), Jack of All Trades (liczba statów, stacki, haste, adaptive), Transcendence | wartość pochodna |

Pełna lista per item wyjdzie automatycznie z tooltipów. Przejrzymy ją na stronie i wtedy wytniesz, co zbędne.

---

## 3. Misc

| Element | Input | Co daje | Dane | Stan |
|---|---|---|---|---|
| Red buff (Crest of Cinders) | wł./wył. | true burn on-hit (15–54 do lvl 18, 60 na lvl 20), spowolnienie 3 s | `mechanics/jungle_pets_objectives.md` | `misc:red` |
| Blue buff (Crest of Insight) | wł./wył. | AH 10/15/20 (lvl 1/6/11), regen many | jw. | `misc:blue` |
| Smoki | liczba stacków na każdy żywioł osobno, razem najwyżej 4 (L3) | Infernal % AD/AP, Mountain % odporności, Ocean regen, Cloud MS, Hextech AH i AS, Chemtech tenacity i heal/shield power | jw. | `misc:dragons` (kontrolki na każdy żywioł) |
| Soul | wybór żywiołu (osobno od stacków) | np. Infernal: eksplozja, Hextech: true dmg i slow, Chemtech: +13% obrażeń poniżej 50% HP | jw. | `misc:dragons` (przełącznik na każdy soul) |
| Aspect of the Dragon (Elder) | wł./wył. | true burn 75 na 25:00, +15 co 2 min do 225, egzekucja < 20% HP | jw. | `misc:elder` |
| Hand of Baron | wł./wył. | 12–48 AD i 20–80 AP według tabeli wiki z interpolacją między punktami, Game minute przybliża czas zabicia Barona | jw. | `misc:baron` |
| Eliksir | jeden z: brak / Iron / Wrath / Sorcery (w grze aktywny jest tylko jeden) | Iron: HP, tenacity; Wrath: AD, physical vamp; Sorcery: AP, true dmg na championach | `items.json` (`effectAmount`) | karty `item:2138`, `2139`, `2140`; silnik ostrzega przy dwóch naraz |
| Eliksiry Triple Tonic | widoczne tylko z Triple Tonic: Avarice (lvl 3, 5 dmg on-hit), Force (lvl 6, 25 adaptive), Skill (lvl 9) | jak obok | `items.json` | Force: `item:2152`; Avarice działa tylko na miniony (tryb 4), Skill to punkt umiejętności (od lvl 9 dodany do punktów, max 18: auto ranks i walidacja rang) |
| Infernal Cinders | stacki (tylko Infernal Rift) | 1 AH na stack | `mechanics/jungle_pets_objectives.md` | `misc:cinders` |
| Minuta gry | liczba | Gathering Storm, Conditioning, Elder, Baron, maksimum biszkoptów, później miniony i wieże | — | — |

Pominięte celowo: Travel Size Elixirs (wczesne, słabsze wersje). Dodam je, jeśli zechcesz.

---

## 4. Summonery

- **Setup:** dwa sloty na summonery (D5: dostępne od razu w custom input i burst).
- **Unsealed Spellbook** dodaje listę dodatkowych, unikalnych summonerów. W walce nic nie robi, ale ich wartości są pokazane.
- **Wartości do pokazania** (w sekcji wartości efektów, przy aktualnym levelu i statach):

| Summoner | Co pokazać | W walce |
|---|---|---|
| Ignite | true dmg łącznie i na tick, Grievous Wounds | tak (obrażenia) |
| Exhaust | spowolnienie, redukcja obrażeń celu | CC, reszta później |
| Smite | obrażenia na potworze / minionie | tryb Minion/Turret (później) |
| Heal | leczenie, MS | tylko pokaz |
| Barrier | tarcza | tylko pokaz |
| Clarity | przywrócona mana | tylko pokaz (w SR tylko przez Spellbook) |
| Cleanse, Flash, Ghost, Teleport | cooldown; Ghost: MS | tylko pokaz |

- **Dane:** `data/normalized/pbe/summoners.json` (lista z klienta i liczby z `shared.cdtb.bin.json`). Wartości do pokazania daje tooltip (`renderSummoner`), np. Heal 220 i Barrier 312 na lvl 11.

---

## 5. Decyzje (2026-12-10)

| # | Temat | Decyzja |
|---|---|---|
| L1 | Staty w walce | przełącznik na kolumnę „Staty w walce (max stacki)”; do tego opcja startu walki ze stackami, z osobnym polem dla każdego efektu (pkt 1.5) |
| L2 | Domyślne inputy bez limitu | Dark Harvest 10 Souli; Grasp, Heartsteel i posągi Hubris 0 |
| L3 | Smoki | stacki na każdy żywioł osobno, razem najwyżej 4, plus wybór soula |
| L4 | Unsealed Spellbook | dodaje unikalne summonery z pokazanymi wartościami; w walce nic nie robi |
