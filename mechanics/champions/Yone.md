# Yone

[Dane PBE](../../data/normalized/pbe/champions/Yone.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Yone) · [Kit](../../engine/src/combat/kits/Yone.ts) · [Karta](../../effects/champions/Yone.json) · [Testy](../../engine/tests/xayah-yone-yunara-ziggs-aphelios.test.ts)

## Rotacje i sterowanie

- Sustained **E → Q → W → R → AA** (powrót z E sam po 5 s). Burst **E → Q → AA → W → R → AA → E**.
- **Way of the Hunter.** Szansa na kryta ×2, nadwyżka ponad 100% zamienia się w AD (0,5 AD za 1%), obrażenia krytyczne −5%. Co drugi atak dzieli obrażenia na fizyczne i magiczne.
- **Q (Mortal Steel).** Cooldown i cast zależą od bonusowego AS, nie od haste. Trzecie użycie w ciągu 6 s to doskok z podrzuceniem. Trafia jak atak (on-hit, kryt).
- **W (Spirit Cleave).** Połowa fizyczna, połowa magiczna, tarcza rośnie z liczbą trafionych.
- **E (Soul Unbound).** 5 s formy ducha, MS rośnie od 10% do 30%. Powrót (ręczny albo po 5 s) powtarza część zadanych obrażeń jako true damage.
- **R (Fate Sealed).** Cast 0,75 s, dwa trafienia po połowie i podrzucenie.

## Rozbieżności PBE i wiki

- Minimalny cast W: PBE ogranicza redukcję do 50% (0,25 s), wiki podaje 0,19 s. Model: PBE, pomiar YO2 jest z nim zgodny.
- Zasób typu 11 w danych to pasek czasu E, umiejętności nic nie kosztują.

## Pomiary (2026-12-14)

- **YO1.** Cooldown E startuje po zakończeniu formy ducha (powrót ręczny albo koniec 5 s).
- **YO2.** Poziom 3, AS 0,657: cast Q około 0,35 s, W około 0,49 s, obrażenia na końcu castu. Z 115% bonusowego AS: cast Q 0,18 s, W 0,264 s, cooldown Q 1,33 s, W 6 s. Wszystko zgodne ze wzorami PBE.

## Założenia

- Cooldown Q i W liczony od początku castu.
- Czas doskoku Q3 liczony z zasięgu i prędkości pocisku z PBE.
- Konwersja kryta na AD jest liczona przed podwojeniem (kolejność efektów arkusza), wynik jest ten sam.

## Miniony

- W: łączne obrażenia na minionie mają minimum zależne od poziomu, 40 na poziomie 1 i 410 na 18 (`MinimumDamageMinions` w PBE: 30, potem +10 za poziom do 8, +20 do 13, +40 dalej; wiki podaje 40–410). Minimum dzieli się po połowie na część fizyczną i magiczną.
- Pierwszy próg tej formuły nie ma w danych poziomu. Wspólny czytnik formuł (`breakpoints` w `engine/src/formula.ts`) pomija taki próg i dawałby 30 na poziomach 1–8. Kit liczy minimum sam, od poziomu 1, zgodnie z wiki. Niesprawdzone w grze.
- `MinionMod` 0,25 z danych W nie ma opisu w tooltipie ani na wiki i nie jest używane.
