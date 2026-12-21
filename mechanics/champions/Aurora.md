# Aurora

[Dane PBE](../../data/normalized/pbe/champions/Aurora.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Aurora) · [Kit](../../engine/src/combat/kits/Aurora.ts) · [Testy](../../engine/tests/anivia-aurora-camille.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → R → AA**. Burst **Q1 → E → R → Q2 → AA**.
- Q1 nakłada klątwę przy trafieniu. Powrót jest dostępny po 0,1 s od trafienia, a bez drugiego kliknięcia następuje automatycznie po 3,5 s. Każda klątwa wraca tylko raz. Q2 jest darmowe. Pełny CD liczymy od wypuszczenia Q1.
- Q2 korzysta z brakującego HP przy powrocie. Wartość podstawowa pochodzi z kalkulacji PBE `{f7c018c7}`. Opcja **Q1 targets stacked on return** zakłada wzajemne przecięcie wszystkich torów. Każdy dodatkowy pocisk zadaje 20% bez dodatkowego stacka pasywki. Bez tej opcji każdy cel dostaje tylko własny powrót.
- Pasywka liczy trafienia na każdym celu oddzielnie. Trzecie trafienie w oknie 4 s zadaje obrażenia od maksymalnego HP. Na championach odnawia grupę do czterech duchów, które leczą co sekundę. Kolejne procki odświeżają czas bez resetowania rytmu leczenia.
- W wykonuje skok w przód lub w tył i daje Realm Hopper na 4 s. Takedown resetuje W. E zadaje obrażenia, spowalnia i cofa Aurorę o 250.
- R zgodnie z ustaleniem jest natychmiastowym AoE ze spowolnieniem oraz premią do MS. Czas premii Realm Hopper bierzemy z wiki oddzielnie od czasu trwania strefy.

## Założenia

Pomijamy skoki R, krawędź portalu, unikanie ataków przez niewidzialność i teren. Q2 trafia oznaczony cel w miejscu. Dodatkowe pociski traktujemy jako trafiające w tej samej chwili. Przyjmujemy liniowe skalowanie Q2 do +50% przy 100% brakującego HP. Ręczne i automatyczne Q2 nie aktywują ponownie Spellblade (AU1). Pozostałe efekty użycia umiejętności zachowują dotychczasowe działanie.

## Miniony

- Q2 zadaje minionom 40% obrażeń (`Q2MinionMod` 0,4 w PBE, wiki tak samo). Dodatkowe pociski przelatujące przez cel dziedziczą ten mnożnik.
- `MinionDamageReduction` 0,1 z danych Q nie ma opisu w tooltipie ani na wiki i nie jest używane.
- Limit obrażeń pasywki na potworach stosujemy do wszystkich nie-championów. Zdrowie miniona w linii jest za małe, żeby go osiągnąć.
