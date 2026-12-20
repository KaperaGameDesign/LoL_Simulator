# Graves

[Dane PBE](../../data/normalized/pbe/champions/Graves.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Graves) · [Kit](../../engine/src/combat/kits/Graves.ts) · [Testy](../../engine/tests/graves-gwen-hwei-irelia.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → W → E → AA**. Burst **AA → Q → AA → E → AA → R**.
- **AA (New Destiny).** Atak wystrzeliwuje 4 pociski. Pierwszy zadaje `SingleBulletDamage`, jest obrażeniami podstawowymi i jako jedyny nakłada on-hity. Każdy kolejny zadaje `MultiBulletDamage` (1/3 pierwszego), nie jest atakiem i korzysta z life stealu. Opcja **Pellets hit** (1–4, domyślnie wszystkie) ustawia liczbę trafień. Kryt wystrzeliwuje 6 pocisków, każdy mocniejszy o `CritDamageRatio` × bonus krytyka. Przy krycie wybrana liczba rośnie proporcjonalnie (4 → 6). W trybie expected uśredniamy oba warianty. Każdy pocisk nakłada osobny ładunek Carve z [Black Cleaver](https://wiki.leagueoflegends.com/en-us/Black_Cleaver), do 4 na atak (wiki Gravesa i Black Cleaver). Ładunek nałożony przez pocisk nie osłabia pancerza dla niego samego, tylko dla następnych.
- **Naboje.** Graves ma 2 naboje. Drugi strzał pada szybciej, niż wynika z AS: po 0,07 s + 0,69 × czas ataku (GR2). Po drugim strzale przeładowuje i nie może atakować. Po jednym strzale bez ataku czeka tyle, ile trwa pełne przeładowanie, potem dobiera nabój przez 1,26 s i w tym czasie nie atakuje. Licznik **Shells** jest na osi czasu.
- **Q.** Opcja **Hits** wybiera oba trafienia (domyślnie), samo przejście albo samą detonację. **Wall behind the target** (domyślnie włączone, 200 jednostek za celem) skraca zapalnik z 2 s do `TerrainCollisionDelay` 0,2 s. Ściana dalej niż koniec zasięgu nie działa. Czas detonacji przy celu to lot do końca (3000), zapalnik i powrót fali (1600).
- **E.** Pobiera manę i startuje CD przy użyciu, ładuje 1 nabój i resetuje timer ataku. **Dash toward the enemy** (domyślnie tak) daje 2 ładunki True Grit i skraca dystans. Dash w inną stronę daje 1 ładunek i oddala. True Grit trwa `BuffDuration`, odświeża go każde obrażenie zadane championowi lub epickiemu potworowi. Każdy trafiający pocisk ataku skraca CD E o `CooldownPerHit`.
- **R.** Opcja **Hit with** wybiera pocisk (`Damage`, domyślnie) albo sam stożek eksplozji (`FalloffDamage`). Jeden przeciwnik nie dostaje obu. Kolejne cele dostają eksplozję. Odrzut cofa Gravesa o `RKnockbackDistance`.
- **W.** Obrażenia i slow po locie granatu. Ograniczenia pola widzenia nie modelujemy.

## Założenia

- **Przeładowanie (GR1, 2026-12-13).** Panel statystyk w grze pokazuje u Gravesa tempo przeładowania 2 naboi zamiast AS (wiki Notes). Prawdziwy AS działa normalnie i arkusz liczy go standardowo. Odczyty tempa: poziom 1: 0,475 · 0,643 przy 105% AS z itemów · 0,651 przy 150%. Poziom 15 bez itemów: 0,665. Poziom 18 ze 150%: 0,891. Wartości 0,651 i 0,891 to maksimum z wiki. Kit interpoluje liniowo między tymi punktami: wzrost z poziomu liczy osobno, bonus z itemów i run rośnie do 105%, potem prawie stoi do 150%. Wiki podaje, że 150–200% znów obniża tempo, bez liczb. Trzymamy wtedy wartość szczytową.
- Czas od drugiego strzału do kolejnego ataku to 1 / tempo + 0,04 s. Nagrania: 2,16 s (model 2,15), 1,60 s (1,60), 1,52 s (1,54). Dobranie jednego naboju trwało 1,23–1,29 s niezależnie od poziomu i AS.
- **Drugi strzał (GR2).** Odstęp między strzałami z nagrań: 1,52 s przy AS 0,475, 1,10 s przy 0,67 i 0,76 s przy 0,99. Dopasowanie 0,07 + 0,69 / AS. Wiki tego nie opisuje.
- Kryt zadaje 6 × ten sam mnożnik. Nie różnicujemy rozrzutu pocisków ani blokowania ich przez jednostki.
- Zasięg i odpychanie pocisków po trafieniu w nie-championy pomijamy.
