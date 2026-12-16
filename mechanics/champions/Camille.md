# Camille

[Dane PBE](../../data/normalized/pbe/champions/Camille.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Camille) · [Kit](../../engine/src/combat/kits/Camille.ts) · [Testy](../../engine/tests/anivia-aurora-camille.test.ts)

## Rotacje i sterowanie

- Sustained **E → R → Q → W → AA**. Burst **E → AA → Q1 → R → AA → Q2**.
- Każde Q obejmuje reset timera i wzmocniony atak na zasięgu AA + 50. W edytorze nie trzeba dokładać AA. Oba ataki nie mogą krytykować, korzystają z efektów ataku i dają MS. Koszt many jest pobierany przy Q1.
- Domyślne Q2 czeka na 1,5 s od trafienia Q1. Opcja **Use Q2 as soon as possible** zezwala na użycie już po 0,25 s. Jeśli atak wystartuje później, nadal może się wzmocnić. W Sustained w czasie ładowania mogą wejść inne akcje. Po 3,5 s okno znika. Pełny CD biegnie od trafienia Q1, także podczas okna drugiego użycia. Q2 i wygaśnięcie okna odsłaniają pozostały czas (CA1).
- Wzmocnione Q2 podwaja bonus Q. Ułamek z kalkulacji PBE `DamageConversionPercentage` dotyczy całego ataku i Spellblade. Najpierw rozliczamy część true, potem fizyczną po pancerzu. Inne on-hity zachowują własny typ. Nie symulujemy wahań momentu gotowości na serwerze.
- P przy ataku na championa daje tarczę na typ obrażeń z testu przeżywalności. Domyślnie fizyczną, bez przewidywania zestawu przeciwnika. True damage omija ją.
- W domyślnie trafia zewnętrzną częścią. Leczenie liczymy od dodatkowych obrażeń po resistach przeciw championom. Wewnętrzna część ma tylko bazowy damage. Zakładamy ustawienie się do wybranego trafienia podczas zamachu. Czas 1,1 s jest uproszczoną blokadą akcji bez nakładania E lub R.
- E łączy Hookshot oraz Wall Dive. **To wall** to droga do ściany, domyślnie 400. **Wall to enemy** to dystans od ściany do przeciwnika. Auto zakłada ścianę z boku pod kątem prostym do kierunku celu. Ręczna wartość zastępuje geometrię. Doliczamy lot haka z prędkością pocisku PBE, oba doskoki z prędkością 1050 + MS oraz ich drogę do Energized. Bez oczekiwania na ścianie. Po lądowaniu działa premia AS również przy pudle. Zasięg trafienia obejmuje promień 130.
- R doskakuje w 0,5 s. On-hit wykorzystuje bieżące HP sprzed trafienia. W PBE pole `ROnHitDamage` jest puste, a aktywna formuła wiki podaje tylko 4/6/8% HP. Strefa wygasa po czasie lub gdy Camille wyskoczy poza nią. Pomijamy untargetability i przesunięcie pobocznych celów.

## Założenia

Ściany nie są modelowane przestrzennie. Dla pierwszego przyciągnięcia używamy tej samej prędkości co dla Wall Dive. Osobne użycie E1 bez E2 i przygotowanie Q bez ataku nie są dostępne.
