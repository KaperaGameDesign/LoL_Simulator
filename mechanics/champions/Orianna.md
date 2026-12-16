# Orianna

[Dane PBE](../../data/normalized/pbe/champions/Orianna.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Orianna) · [Kit](../../engine/src/combat/kits/Orianna.ts) · [Karta](../../effects/champions/Orianna.json) · [Testy](../../engine/tests/orianna-rakan-ryze-senna.test.ts)

## Rotacje i sterowanie

- Sustained **Q → R → W → AA** (E tylko ręcznie). Burst **Q → R → W → AA → E → AA**.
- **Piłka** ma w modelu dwie pozycje: na Oriannie (start walki) albo na głównym celu. Q przenosi ją na cel, E ściąga z powrotem. W, E i R rzucone w trakcie lotu czekają, aż piłka się zatrzyma (wiki: buforowanie), więc Q → W zawsze trafia. Oś czasu pokazuje to jako oczekiwanie.
- **P (Clockwork Windup).** Każdy atak: 10–50 wg poziomu + 15% AP obrażeń magicznych on-hit (proc). Kolejne ataki w ten sam cel w ciągu 4 s dają ładunek (maks. 2), każdy +15% tych obrażeń. Zmiana celu zeruje ładunki.
- **Q (Command: Attack).** Bez czasu castu. Piłka leci do celu z prędkością 1400 i zadaje obrażenia po dotarciu. Jeśli już jest na celu, obrażenia wchodzą od razu. Kolejne cele dostają 70%.
- **W (Command: Dissonance).** Bez czasu castu, promień 225 wokół piłki. Zadaje obrażenia, gdy piłka jest na celu albo gdy Orianna trzyma piłkę, a cel stoi do 225 jednostek od niej. W przeciwnym razie tylko koszt i CD (MS dla Orianny nie jest modelowany).
- **E (Command: Protect).** Bez czasu castu. Piłka wraca do Orianny z prędkością 1850 i daje tarczę na 2,5 s po dotarciu. Wracając z celu, zadaje mu obrażenia w chwili rzucenia (`E:pass`, pomiar OR1). Przełącznik **The returning Ball passes through the enemy** przy akcji E wyłącza te obrażenia, gdy wróg nie stoi na drodze piłki. Gdy Orianna trzyma piłkę, ma +6–30 pancerza i MR (karta, przełącznik wewnętrzny `home`).
- **R (Command: Shockwave).** Cast 0,5 s, promień 415 wokół piłki, stun 0,75 s. Zasada zasięgu jak przy W.

## Rozbieżności PBE i wiki

- Czas castu Q, W i E: PBE podaje domyślne 0,25 s, wiki „none". Przyjęto brak castu.

## Założenia

- E wracające z celu trafia ten cel od razu (piłka zaczyna lot na nim).
- Piłka „na celu" porusza się razem z celem. Smycz, piłka zostawiona na ziemi obok celu i E na sojusznika nie są modelowane.
- Nie są modelowane: MS i slow pola W poza czasem CC, przyciągnięcie z R.
