# Nagrywanie testów (OBS) — G2 windup i inne pomiary czasu

## Dlaczego czarny ekran

Źródło „Game Capture” jest ustawione na **`[LeagueClientUx.exe]: League of Legends`**. To lobby, czyli launcher, a nie gra. Gra to osobny proces, **`League of Legends.exe`**, i pojawia się na liście dopiero po wejściu do meczu (od ekranu ładowania).

## Ustawienia OBS

1. Wejdź do Practice Tool, tak żeby gra była uruchomiona.
2. W OBS kliknij dwukrotnie źródło **Game Capture**:
   - **Mode:** `Capture specific window`;
   - **Window:** `[League of Legends.exe]: League of Legends (TM) Client`;
   - **Window Match Priority:** `Match title, otherwise find window of same executable` (wtedy źródło działa też w kolejnych meczach).
   - Prościej: **Mode** `Capture any fullscreen application`.
3. W grze ustaw **Window Mode: Borderless** (Esc → Video). Z Borderless przechwytywanie działa najpewniej.
4. Jeśli nadal jest czarno:
   - dodaj źródło **Window Capture** z tym samym oknem i **Capture Method: Windows 10 (1903 and up)**;
   - albo uruchom OBS jako administrator.
5. **Settings → Video:** FPS 144 zostaw. Im więcej klatek, tym dokładniej: 144 FPS = 6,9 ms na klatkę. Gra musi mieć co najmniej tyle FPS (masz ~240).
6. **Settings → Output → Recording:**
   - format `mp4` albo `Hybrid MP4`;
   - encoder NVENC;
   - jakość „High” albo „Indistinguishable”.

   Rozdzielczość 1920×1080 wystarczy.

## Co nagrywać

Nagrania są potrzebne tylko do testów czasu z `PRACTICE_TOOL_TESTS.md`, które dotyczą ogólnych mechanik (np. **G2b**: windup przy dużym AS). Czasów konkretnych championów nie mierzymy, tylko bierzemy je z danych PBE.

1. Ataki zaczynaj od stania: prawy klik na manekina, po trafieniu **S**, chwila przerwy, powtórz (3–5 razy).
2. Pliki wrzuć do `LoL tool/sources/recordings/` (albo podaj ścieżkę). Klatki mogę policzyć sam (OpenCV), albo podaj swoje pomiary, jak przy Katarinie.
