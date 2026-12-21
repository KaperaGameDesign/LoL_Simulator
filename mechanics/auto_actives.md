# Automatyczne aktywy przedmiotów

[Silnik](../engine/src/combat/sim.ts) (`useReadyActives`) · [Testy](../engine/tests/auto-actives.test.ts)

Opcja **Use item actives** (ustawienia walki, sekcja Rotation, oraz nagłówek optymalizatora) sprawia, że postać sama używa aktywów posiadanych przedmiotów. Bez niej aktyw działa tylko wtedy, gdy jest wpisany w rotację Custom. W scenariuszu silnika to pole `autoActives`; w UI opcja jest domyślnie włączona.

Powód: optymalizator podmienia przedmioty przy stałej rotacji, więc aktyw testowanego przedmiotu nigdy nie był użyty. Hextech Gunblade wypadał przez to gorzej niż przedmioty z pasywnym efektem.

## Reguły

- **Kiedy.** Gdy postać jest wolna, przed kolejną akcją rotacji (Burst, Custom) albo przed wyborem akcji z priorytetu (Sustained). Aktyw musi być gotowy, a cel w jego zasięgu.
- **Bez czekania.** Rotacja nie czeka na cooldown aktywa i nie podchodzi po zasięg. Aktyw poza zasięgiem zostanie użyty przed pierwszą akcją, przy której cel jest już w zasięgu.
- **Kolejność.** Według slotów przedmiotów. Aktyw z czasem castu (hydry, Rocketbelt) zajmuje postać jak zwykła akcja; następny aktyw i następna akcja ruszają po nim.
- **Aktyw wpisany w rotację.** Przedmiot, którego aktyw jest w rotacji Custom, nie jest używany automatycznie. Decyduje miejsce wskazane przez gracza.
- **Titanic Hydra.** Jej aktyw tylko wzmacnia następny atak i resetuje timer ataku, więc czeka, aż postać wykona atak. W rotacji bez ataków nie jest używany.
- **Wszystkie aktywy.** Także obronne i użytkowe (Locket, Redemption, Youmuu's, Shurelya's). Używane są od razu, na początku walki.
- **Sustained.** Aktyw wraca po swoim cooldownie (item haste).
- **Summoner spelle** nie są używane automatycznie.

## Uproszczenia

- Moment użycia nie jest optymalizowany. Profane Hydra zadaje więcej celowi z niskim HP, a tarcza Locket byłaby lepsza później; model używa ich przy pierwszej okazji.
- Rocketbelt używany na starcie przesuwa postać o 275 jednostek do celu, co może zmienić zasięgi dalszych akcji.
- Na osi czasu automatyczny aktyw ma własny wiersz. Numery akcji rotacji się nie zmieniają.
