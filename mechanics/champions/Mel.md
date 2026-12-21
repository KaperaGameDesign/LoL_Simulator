# Mel

[Dane PBE](../../data/normalized/pbe/champions/Mel.json) · [League Wiki i Notes](https://wiki.leagueoflegends.com/en-us/Mel) · [Kit](../../engine/src/combat/kits/Mel.ts) · [Testy](../../engine/tests/fiora-kassadin-leblanc-lissandra-malzahar-locke-mel.test.ts)

## Rotacje i sterowanie

- Sustained **Q → E → R → AA** (W domyślnie wyłączone). Burst **E → Q → AA → W → AA → R**.
- **P (Searing Brilliance).** Każdy cast umiejętności daje 3 pociski na następny atak (maks. 9, 5 s). Atak wystrzeliwuje wszystkie, każdy zadaje `PassiveBonusMissileDamage` (4–30 wg poziomu + 4% AP) obrażeń magicznych.
- **Overwhelm.** Każda instancja obrażeń z ataku, pocisku pasywki i umiejętności dodaje ładunek na 5 s (itemy i runy nie). Zapisane obrażenia: `PassiveFlatDamage` + `PassiveStackDamage` za ładunek (50 + 2 bez R, rosną z rangą R). Gdy zapisane obrażenia po odporności na magię są co najmniej równe zdrowiu i tarczy celu, następny ładunek je detonuje. Licznik ładunków jest na osi czasu.
- **Q (Radiant Barrage).** Cast 0,35 s, 6–10 eksplozji w ciągu 0,5 s. Pierwsza zadaje `InitialDamage`, kolejne `SubsequentDamage`. Opcja **Explosions that hit the target**. Po całej salwie CD skraca się o 0,5–1 s, jeśli trafiła championa.
- **W (Rebuttal).** Natychmiastowe, tarcza na 2 s. Opcja **Projectiles reflected** (0–7): odbite pociski wracają 0,75 s później, pierwszy za `InitialDamage`, kolejne za `SubsequentDamage`.
- **E (Solar Snare).** Cast 0,25 s, kula 1100. Obrażenia i root 0,8–1,0 s do 1,6–2,2 s, rosnący z przebytą odległością (pełny przy 1000 jednostek). Pole wokół kuli: 8 ticków na sekundę. Opcja **Time in the field (s)**, domyślnie 0,5 s.
- **R (Golden Eclipse).** Cast 0,75 s. `UltFlatDamage` + `UltStackDamage` za każdy ładunek Overwhelm na celu. W Custom R czeka na pierwszy ładunek z lecącego pocisku. Bez ładunków pomija rzut bez kosztu i cooldownu. Sustained czeka z R na ładunki.

## Rozbieżności PBE i wiki

Brak. Koszty i CD zgadzają się z wiki po poprawce normalizacji z 14.12.2026 (gra czyta bloki `Cooldown` i `manaValues`).

## Założenia

- Eksplozje Q: czasy z pomiaru ME1 dla rangi 1 (6 trafień w 0,569 s) i rangi 5 (10 trafień w 0,5 s, na nagraniu widać 9, siódme interpolowane). Rangi 2–4 równo rozłożone. Pierwsza po locie pocisku (3200). Mel może działać od razu po 0,35 s castu (potwierdzone).
- Pociski pasywki lądują rozłożone na 0,32 s, niezależnie od liczby (pomiar ME2: 9 ładunków w 0,333 s, 3 w około 0,31 s).
- Pole E: 4 ticki przy kuli przechodzącej przez cel, 9 ticków w 1,2 s przy kuli zatrzymanej na celu (pomiar ME3). Domyślnie 0,5 s, dłuższy czas ustawia opcja.
- Obrażenia R wchodzą na końcu castu.
- Próg detonacji Overwhelm nie uwzględnia wzmocnień obrażeń (zgodnie z wiki).
- Nie są modelowane: MS z W, slow pola E, błąd z 5 dodatkowymi ładunkami przy detonacji.

## Miniony

- E: kula i pole zadają minionom 50% obrażeń (`MinionMod` 0,5 w PBE, wiki tak samo).
- Overwhelm: stała część obrażeń (pierwszy ładunek) to na minionach 55% (`FlatMinionMod` 0,55; wiki: o 45% mniej). Część za kolejne ładunki bez zmian. Ten sam mnożnik obniża próg detonacji na minionie.
