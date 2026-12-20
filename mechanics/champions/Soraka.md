# Soraka

[Dane PBE](../../data/normalized/pbe/champions/Soraka.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Soraka) · [Kit](../../engine/src/combat/kits/Soraka.ts) · [Testy](../../engine/tests/seraphine-soraka-smolder-swain-syndra.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → AA** (W i R tylko ręcznie). Burst **Q → E → AA → AA**.
- **P (Salvation).** MS nie jest modelowany (decyzja gracza).
- **Q (Starcall).** Cast 0,25 s. Gwiazda spada 0,25 s po caście plus 0,05 s za każde 50 jednostek zasięgu powyżej 50, do 1 s na 800 (tabela wiki, liczona liniowo: 0,001 s na jednostkę). Slow 30% na 1,5 s. Po trafieniu championa gwiazda wraca do Soraki (1400) i daje Rejuvenation: leczenie przez 2,5 s w 12 tickach co 0,2 s (4 × 15%, 4 × 5,5%, 4 × 4,5%).
- **W (Astral Infusion).** Tylko na sojusznika; model zakłada jednego obok. Efekt przed czasem castu. Kosztuje 10% maksymalnego zdrowia Soraki. Z Rejuvenation koszt spada o 80–100% wg rangi, a sojusznik też dostaje Rejuvenation.
- **E (Equinox).** Cast 0,25 s. Obrażenia dla championów przy caście, po 1,5 s drugie takie same z rootem 1–2 s.
- **R (Wish).** Efekt przed czasem castu. Leczy Sorakę i sojusznika. Przełącznik **The ally is below 40% health** daje sojusznikowi +50%. Soraka dostaje +50% sama, gdy ma mniej niż 40% HP. Leczenie sojusznika jest oznaczone jako ult, więc Axiom Arcanist dodaje do niego 12% (nie do leczenia samej Soraki, wiki). Czy Wish łapie stawkę obszarową 8%, sprawdzi test SO1.

## Rozbieżności PBE i wiki

- Zasięg E: PBE 875, wiki 925. Przyjęto wiki.
- Q rank 6 w danych (CD 3 s) nie jest dostępny w grze.

## Założenia

- Tabela wiki ma kroki co 50 jednostek; model liczy liniowo między nimi (decyzja gracza).
- Leczenie sojusznika liczy się w wynikach leczenia jako leczenie sojusznika. Silence z E, MS z Q i z pasywki nie są modelowane.
