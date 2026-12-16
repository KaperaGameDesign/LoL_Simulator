# Lissandra

[Dane PBE](../../data/normalized/pbe/champions/Lissandra.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Lissandra) · [Kit](../../engine/src/combat/kits/Lissandra.ts) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **R → Q → W → E → AA**. Burst **E → Q → W → R → AA**.
- **Q (Ice Shard).** Cast 0,25 s, pocisk 2200, zasięg 825. Przechodzi przez wszystkie cele, slow 1,5 s.
- **W (Ring of Frost).** Bez czasu castu, promień 275, root 1,25–1,65 s.
- **E (Glacial Path).** Cast 0,25 s. Szpon startuje z prędkością 1200 i zwalnia do 640 w ciągu 1,25 s, maks. 1025 jednostek. Obrażenia w chwili, gdy szpon mija cel. Drugi E (od 0,5 s po caście, do około 0,25 s po zatrzymaniu szponu) przenosi Lissandrę tam, gdzie jest szpon, nic nie kosztuje i liczy się jako cast (wiki Notes). CD biegnie od pierwszego castu. Sustained nie używa blinka sam.
- **R (Frozen Tomb).** Dwa przyciski. Na wrogu: cast 0,375 s, stun 1,5 s i obrażenia. Na sobie: natychmiast, 2,5 s stazy (Lissandra nic nie robi), leczenie `HealAmount` zwiększone o procent brakującego zdrowia w chwili castu (do ×2), obrażenia dla celu, gdy lód do niego dotrze.

## Rozbieżności PBE i wiki

- Czas castu W: PBE podaje domyślne 0,25 s, wiki „none". Przyjęto brak castu.

## Założenia

- Położenie szponu liczone przy stałym opóźnieniu z 1200 do 640 w 1,25 s: 600 jednostek po 0,56 s, koniec drogi po 1,07 s. Do sprawdzenia: LI1.
- Lód z R na sobie rozchodzi się od promienia 292 do 550 w 1,5 s. Cel bliżej niż 292 dostaje obrażenia od razu.
- Nie są modelowane: Frozen Thrall z pasywki, slow lodu z R, niewrażliwość w stazie.
