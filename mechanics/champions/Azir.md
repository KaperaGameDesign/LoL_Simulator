# Azir

[Dane PBE](../../data/normalized/pbe/champions/Azir.json) · [Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Azir) · [Kit](../../engine/src/combat/kits/Azir.ts) · [Testy](../../engine/tests/bard-azir-gangplank.test.ts) · [Obserwacje PBE](../../verification/cases/combat/2026-12-13_bard_azir_gp.json)

## Żołnierze

W przyzywa żołnierza na 10 s i nie zmienia timera AA. Przyjmujemy, że każdy aktywny żołnierz może sięgnąć wybranego celu. Komenda AA powoduje jedno jednoczesne trafienie z łącznym mnożnikiem 1 + 0,25 × (liczba żołnierzy − 1). On-attack i on-hit działają raz na podstawowym celu. Pierwszy cel otrzymuje obrażenia magiczne oznaczone także jako podstawowy atak. Przebicie kolejnych celów stosuje poziomowy modyfikator PBE.

W PBE OnHitMultiplier wynosi **0,67**. Na wiki występuje 0,5. Wybór PBE odtwarza wszystkie wyniki z 6. poziomu przy założeniu W3, dwóch odłamków adaptive i 0 MR. Test porównuje część całkowitą obrażeń, silnik zachowuje ułamki. On-hity nie mnożą się z kolejnymi żołnierzami.

| Wyposażenie | 1 | 2 | 3 | 4 |
|---|---:|---:|---:|---:|
| Bez itemów | 89 | 111 | 133 | 155 |
| Nashor's Tooth | 148 | 181 | 213 | 245 |
| Lich Bane z procem | 209 | 244 | 279 | brak pomiaru |

## Pozostałe akcje

- Q i E wymagają żołnierza. Q zadaje obrażenia raz na cel przy zakończeniu castu. Pomijamy osobne trasy i czasy lotu żołnierzy.
- E zawsze daje tarczę. Trafienie championa zatrzymuje doskok i przywraca jeden ładunek W, do limitu dwóch. Po odznaczeniu kolizji zostaje doskok i tarcza. Dystans do żołnierza przybliżamy bieżącym dystansem do celu.
- W używa osobnych timerów blokady 1,5 s i ładowania amunicji z Ability Haste. Kolejne ładunki odnawiają się po kolei.
- R zadaje AoE i nakłada airborne. Model pomija geometrię ściany i zmianę pozycji przeciwnika.
- Pomijamy pasywkę, przyspieszone wygasanie pod wieżą oraz podążanie za żołnierzem przesuwanym przez Q podczas E.

## Life steal i zwroty cooldownu

- Atak żołnierza nie daje life stealu (wiki). On-hity z tego ataku nadal go naliczają. Omnivamp działa bez zmian.
- Zwrot cooldownu po zabójstwie (Transcendence) skraca bieżące ładowanie ładunku W o ułamek pozostałego czasu. Dotyczy wszystkich umiejętności z ładunkami opartych na `ammo`. Założenie bez pomiaru w grze.
