# Malzahar

[Dane PBE](../../data/normalized/pbe/champions/Malzahar.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Malzahar) · [Kit](../../engine/src/combat/kits/Malzahar.ts) · [Karta](../../effects/champions/Malzahar.json) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **E → W → Q → R → AA**. Burst **E → W → Q → R**.
- **Q (Call of the Void).** Cast 0,25 s, obrażenia i silence po kolejnych 0,4 s. Odświeża czas E na trafionym celu.
- **W (Void Swarm).** Bez czasu castu. Przywołuje Voidlinga plus po jednym za każdy ładunek Zz'Rot Swarm (maks. 2, ładunek za każdy cast Q, E lub R). **Zz'Rot Swarm stacks at the start** w panelu, domyślnie 2. Voidlingi pojawiają się 0,57 s, 1,07 s i 1,57 s po caście (pomiar MZ1) i żyją 8–10 s. Atakują same: obrażenia magiczne `VoidlingBonusDamageTooltip` (baza wg poziomu + 12–20 + 40% bonusowego AD + 20% AP), na epickich potworach ×0,5. Obrażenia petów nakładają efekty zaklęć, wszystkie Voidlingi z jednego castu to jedna instancja castu (wiki).
- **E (Malefic Visions).** Cast 0,25 s. 16 ticków co 0,25 s przez 4 s, razem `TotalDamage`. Q i R na tym celu ustawiają czas trwania od nowa.
- **R (Nether Grasp).** Kanał do 2,5 s, supresja, 10 ticków wiązki co 0,25 s (razem `TotalDamageTooltip`). Null Zone pod celem: tick co 0,5 s przez 5 s, każdy (1 / 1,5 / 2% + 0,25% za 100 AP) maksymalnego zdrowia, limit 120 na potworach. Opcje: **Channel (s)** skraca kanał, **Target stays in the Null Zone (s)** domyślnie 3 s (2,5 s supresji i chwila na wyjście).

## Założenia

- Odstęp ataków Voidlinga pochodzi z tabeli petów na wiki (AS 0,665 na poziomie 1, 0,891 na 18), bo w danych PBE nie ma rekordu Voidlinga. Pomiar MZ1 potwierdził 1,50 s na poziomie 1.
- Pomiar MZ1 (Malzahar 650 jednostek od kukły): pierwszy atak 1,07 s po pojawieniu się, pierwszy Voidling atakuje drugi raz już po 0,52 s, potem normalnie. Drugi Voidling musiał obejść kukłę i zaczął po 2,03 s, bez szybkiego drugiego ataku. Model: każdy zaczyna po 1,07 s, szybki drugi atak ma tylko pierwszy. Przy innej odległości pierwszy atak może paść w innym czasie.
- Voidlingi zawsze atakują główny cel, nie giną przed czasem i nie tracą czasu na dojście.
- Nie są modelowane: Void Shift, przeskok E po śmierci celu i zwrot many.

## Miniony

- W: Voidlingi zadają potrójne obrażenia (`LaneMinionMod` 3) minionowi, na którym trwa Malefic Visions. Nazwa pola sugeruje wszystkie miniony w linii, ale wiki ogranicza premię do zainfekowanych i tak to działa w modelu.
- E: tick, który zostawia minionowi najwyżej 10–30 zdrowia (`MinionExecuteThreshold`: 10 + 2 za poziom do poziomu 11), zabija go. W modelu to osobne trafienie „Malefic Visions · execute" z obrażeniami nieuchronnymi równymi pozostałemu zdrowiu. Próg sprawdzamy tylko po ticku E, nie po obrażeniach z innych źródeł.
- Limit obrażeń Null Zone (R) dla minionów i potworów działał już wcześniej.
