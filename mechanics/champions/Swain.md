# Swain

[Dane PBE](../../data/normalized/pbe/champions/Swain.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Swain) · [Kit](../../engine/src/combat/kits/Swain.ts) · [Karta](../../effects/champions/Swain.json) · [Testy](../../engine/tests/seraphine-soraka-smolder-swain-syndra.test.ts)

## Rotacje i sterowanie

- Sustained **R → E → W → Q → AA** (Demonflare, gdy tylko gotowy). Burst **W → E → R → Q → AA → Q → R**.
- **Soul Fragments** w panelu: 15 maks. HP za każdy. W walce fragment (z W i z przyciągnięcia E) dodaje 15 HP i leczy 6% maks. HP.
- **Q (Death's Hand).** Cast 0,25 s. Pierwszy bolt 60–180 + 45% AP, każdy kolejny +25%. Liczba boltów z odległości (pomiar SW3): 1 tylko na samym końcu zasięgu (powyżej 710), 2 do 710, 3 do 500, 4 do 330, 5 do 190. W grze zależy to też od celowania: przy 525 zwykle 2, rzadko 3; przy 235 zwykle 4, rzadko 3. **Bolts that hit** przy akcji nadpisuje tę liczbę.
- **W (Vision of Empire).** Cast 0,25 s, obrażenia 1,5 s od początku castu (pomiar SW1), slow 50% na 1,5 s, fragment z każdego trafionego championa.
- **E (Nevermove).** Cast 0,25 s. Fala leci 850 jednostek i wraca; wybucha na pierwszym wrogu w drodze powrotnej, root 1,5 s. Czas od początku castu do trafienia z pomiaru SW2: 0,868 s na 850 jednostkach, 0,958 s na 525, 1,104 s na 235, liniowo między punktami. Przełącznik **Pull as soon as the root lands** (domyślnie włączony) od razu przyciąga i zabiera fragment. Po wyłączeniu drugie E w czasie roota robi to ręcznie i jest darmowe.
- **R (Demonic Ascension).** Cast 0,5 s. Co 0,5 s wysysa wrogów w zasięgu 650: obrażenia i leczenie na cel. Demonic Energy: 50 na start, ubywa 10/s (15/s po 5 s), wysysanie championa oddaje 20/s. Kończy się przy 0.
  - **Demonflare:** drugie R, dostępne po 2 s, cast 0,25 s, CD 8 s, nie kończy ulta. Gdy ult się kończy, a Demonflare jest gotowe, rzuca się samo.
  - Po ostatniej zaplanowanej akcji energia przestaje się odnawiać, więc ult wygasa (do 5 s wysysania) zamiast trwać bez końca.

## Rozbieżności PBE i wiki

- Brak różnic w liczbach. Wiki nie podaje, od kiedy biegnie CD R; przyjęto koniec castu.

## Założenia

- Bliżej niż 235 jednostek czas E rośnie dalej tym samym nachyleniem (brak pomiaru).
- Progi boltów Q między punktami pomiaru (3 → 4 i 4 → 5) są szacowane.
- Przyciągnięcie nie zmienia odległości celu. Energia nie odnawia się za zabójstwa. Fragmenty z ginących championów nie są modelowane.
