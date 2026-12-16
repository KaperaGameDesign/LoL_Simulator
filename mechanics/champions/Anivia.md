# Anivia

[Dane PBE](../../data/normalized/pbe/champions/Anivia.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Anivia) · [Kit](../../engine/src/combat/kits/Anivia.ts) · [Testy](../../engine/tests/anivia-aurora-camille.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → E → AA**. R pozostaje aktywne. Przy lecącym Q priorytet E uwzględnia czas potrzebny do nałożenia Iced.
- Burst **R on → Q → AA → E → R off**. AA opóźnia E, które z 600 jednostek może wyprzedzić Q.
- Q domyślnie przechodzi przez cel i wybucha na nim. **Pass through only** zachowuje spowolnienie i Iced, pomija eksplozję i stun. Oba trafienia korzystają z jednego użycia. Czas eksplozji przyjmujemy równy trafieniu.
- W opcjonalnie powoduje krótkie przemieszczenie jako efekt kontroli na 0,1 s. Pomijamy teren i zmianę pozycji celu.
- E sprawdza Iced przy trafieniu. Efekt trwa 3 s od Q lub ticka rozwiniętej burzy.
- Pierwsze kliknięcie R włącza burzę. Drugie ją wyłącza po minimum 1 s. **Wait** pozwala przedłużyć działanie R na końcu Custom. Liczenie burzy kończy się wraz z ostatnim krokiem, bez sztucznego dopisywania obrażeń aż do wyczerpania many.

## Założenia

R pobiera koszt początkowy i zadaje pierwszy tick w klatce aktywacji. Kolejne raty many i ticki obrażeń przychodzą razem co 0,5 s (pomiar AN1). Pierwsze trzy trafienia przypadają na 0, 0,5 i 1 s. Od 1,5 s obrażenia są potrójne. Przy wyłączeniu dochodzi dodatkowy tick, także przy braku many na kolejną ratę. Wyłączenie uruchamia pełny CD. Zasięg utrzymania sprawdzamy przy tickach. Przełączanie R nie aktywuje Spellblade. Częstotliwość odświeżania slowa w modelu odpowiada obrażeniom.

Zgodnie z ustaleniem pomijamy Rebirth. Silnik nie przerywa R przez CC przeciwnika.
