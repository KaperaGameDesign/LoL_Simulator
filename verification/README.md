# Weryfikacja w grze

**Na start** — [próby na PBE](PRACTICE_TOOL_TESTS.md) · [otwarte założenia](ASSUMPTIONS.md) · [potwierdzone pomiary](cases/).

Pierwszeństwo mają dane z bieżącego PBE. Brakujące reguły sprawdzamy na wiki, łącznie z tabelami w dymkach. Zakres w tekście może kończyć się na poziomie 20, a formuła może używać poziomu 18 jako punktu odniesienia. Do gry trafiają tylko pytania, których te źródła nie rozstrzygają.

Każdą próbę zaczynamy od pytania, które rozstrzyga wynik. Wskazujemy konkretny licznik, liczbę obrażeń albo moment animacji i najkrótszą wystarczającą odpowiedź. Dodatkowe kroki mają sens, jeśli bez nich można pomylić dwie mechaniki.

Odczyty z gry zapisujemy w `cases/`. W `engine/` polecenie `npm test` sprawdza przypadki statystyk oraz te interakcje, dla których istnieje test silnika.

- `cases/*.json`: przypadki testowe, jeden plik na sesję lub temat. Nazwa: `RRRR-MM-DD_temat.json`.
- [cases/combat](cases/combat/) zawiera pomiary serii ataków i interakcji. Pole `observations` przechowuje odczyty gracza, a `reconstruction` opisuje przyjęte do odtworzenia warunki. [Testy Jinx](../engine/tests/pbe-jinx.test.ts) odtwarzają A63, M1, M2, J4 i J7. [Testy Ezreala](../engine/tests/pbe-ezreal.test.ts) sprawdzają itemy z EZ1 i EZ2 na grywalnym Q oraz stacki i detonację W z EZ3 i EZ4. [Testy A74](../engine/tests/pbe-hydra.test.ts) porównują rytm AA Katariny z Ravenous i Titanic Hydrą. [Testy z 13.12](../engine/tests/pbe-runes-buffs.test.ts) obejmują Titanborn, Gunblade i Guardiana. [Pomiary Briar i Shena](../engine/tests/pbe-defense.test.ts) sprawdzają regenerację i licznik Axiom. [Testy przedmiotów](../engine/tests/pbe-items.test.ts) sprawdzają A75–A76 i A78–A83. [Testy buffów](../engine/tests/misc.test.ts) sprawdzają też tabele wiki.
- `PRACTICE_TOOL_TESTS.md`: lista rzeczy do sprawdzenia w grze, z instrukcją.
- `INTERACTIONS.md`: interakcje itemów i run (co liczy silnik, co sprawdzić).
- `CHAMPION_TESTS.md`: testy Katariny, Jinx i Ezreala.
- `ASSUMPTIONS.md`: niepotwierdzone wybory silnika z ID (`❓ A46`).
- Zrzuty ekranu odkładamy do `sources/screenshots/`, a ścieżkę wpisujemy w pole `source`.

## Format przypadku

```json
{
  "source": "skąd są liczby (ścieżka do zrzutu / opis)",
  "date": "2026-12-09",
  "patch": "PBE 27.1",
  "champion": "Ryze",          // opcjonalnie: arkusz statów tego championa
  "level": 7,
  "shards": [5007, 5001, 5001], // runy i shardy w buildzie (ID)
  "itemsOwned": [1038, 3006],   // kupione itemy: staty i karty efektów (effects/)
  "ranks": { "Q": 1 },          // rangi skilli (dla kart championa)
  "state": { "champion:Jinx": { "excited": 1 } },  // stan kart efektów (stacki, przełączniki); domyślnie jak po kupnie
  "bonusStats": { "ap": 20 },   // inne bonusy, jeśli trzeba
  "variants": [ { "name": "+ Sterak's", "itemsOwned": [3111, 3053], "championStats": [ ... ] } ],  // kilka buildów jednego testu: każdy wariant nadpisuje wspólne pola
  "championStats": [ { "stat": "mana", "expected": 639, "tolerance": 0.5 },
                    { "stat": "attackSpeed", "formula": "bonus", "expected": 1.12, "tolerance": 0.005 } ],  // formula: "bonus" = sam bonus
  "attackTiming": [ { "windup": 0.229, "tolerance": 0.014 } ],   // windup w s przy AS z arkusza
  "spells":       [ { "slot": "R", "rank": 1, "calc": "ADDamageCalc", "expected": 14.56, "tolerance": 0.001 },
                    { "slot": "Q", "rank": 1, "field": "cooldown", "expected": 8.33, "tolerance": 0.005 },
                    { "slot": "Q", "rank": 1, "field": "cost", "expected": 80, "tolerance": 0 } ],
  "items":        [ { "id": 3091, "calc": "MinOnHitScaling", "expected": 26, "tolerance": 0.5, "shown": "tekst z gry" } ],
  "levelCurves":  [ { "id": 9503, "calc": "TotalDamage", "level": 18, "ranged": false, "expected": 200, "tolerance": 0.01 } ],
  "runes":        [ { "id": 8466, "calc": "TotalDamage", "ranged": true, "baseStats": { "hp": 1000 }, "expected": 15, "tolerance": 0.01 } ]
}
```

- **tolerance:** gra zaokrągla liczby w tooltipach, więc dla wartości całkowitych zwykle 0,5.
- **calc:** nazwa wzoru z danych. Listę wzorów obiektu i ich wartości znajdziesz w `reports/pbe/` (items/, runes.md, champions/).
- **spells:** `calc` = wzór skilla (wynik to wartość, np. obrażenia, a nie sam procent z tooltipu), `field: cooldown` = CD z uwzględnieniem AH, `field: cost` = koszt. Opcjonalne `spell` = nazwa sub-spella (domyślnie główny).
- **observations:** pomiary, których silnik jeszcze nie umie sprawdzić automatycznie (sumy kombinacji, R z itemami). Zapisujemy je z wyliczeniem; staną się testami, gdy powstanie silnik walki.
- **Liczby nad celem** są obcinane (95,65 → 95), więc dla nich `expected` = wartość + 0,5 i tolerancja 0,5. „Last hit” i sumy manekina są zaokrąglane normalnie.
- **Panel statów (C):** AP i tenacity (w pełnych %) są zaokrąglane, MS jest obcinane (365,6 → 365, więc `expected` 365,5 ± 0,5).
- **HP w HUD** jest zaokrąglane w górę. W `expected` wpisuj wartość z HUD-u z tolerancją 0,5 albo dokładną wartość, jeśli ją znasz.
- **Manekin w Practice Tool:** 1000 HP, 0 armora, 0 MR.
- Testy całych kombinacji dojdą razem z silnikiem walki (etap 3).
