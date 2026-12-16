# Założenia do sprawdzenia

## Pytania na PBE

**13.12.2026 — brak otwartych pytań o przedmioty i runy.** [Wyniki i ograniczenia modelu](INTERACTIONS.md#wyniki) opisują m.in. skalowanie Wit's End przy wysokim HP i przyjęty rytm leczenia Protoplasm Harness. Kolejne ID zaczynamy od A85.

Najpierw sprawdzamy dane PBE i tabele wiki. Dopiero gdy brakuje odpowiedzi, wybieramy konkretną próbę. [Wyniki zakończonych prób](PRACTICE_TOOL_TESTS.md).

| Test | Co chcemy ustalić? | Na co patrzeć i co podać |
|---|---|---|

## Jak obecnie liczy silnik

ID łączy pytanie z komentarzem w kodzie lub polem `note` karty efektu. `npm test` sprawdza, czy wszystkie oznaczenia z kodu i kart są w rejestrze. Po pełnym potwierdzeniu przenosimy regułę do `mechanics/` i usuwamy wpis. Częściowy wynik zawęża pytanie.

| ID | Założenie | Gdzie |
|---|---|---|
