# SantaRoute – planowanie tras Mikołajów

Aplikacja dla koordynatora, który rozsyła kilku Mikołajów (kierowców) na wizyty u klientów.
Godziny wizyt są **ustalone z klientami i nigdy nie są zmieniane** – aplikacja decyduje tylko,
**który Mikołaj jedzie na którą wizytę**, tak aby wszyscy razem jeździli jak najkrócej.

Cała aplikacja jest po polsku i działa w przeglądarce (komputer, tablet, telefon).

---

## Spis treści

1. [Jak to działa w skrócie](#jak-to-działa-w-skrócie)
2. [Codzienna praca – krok po kroku](#codzienna-praca--krok-po-kroku)
3. [Koszty – aplikacja jest darmowa](#koszty--aplikacja-jest-darmowa)
4. [Odczyt screenshotów rezerwacji](#odczyt-screenshotów-rezerwacji)
5. [Gdzie są dane i jak je przekazać innej osobie](#gdzie-są-dane-i-jak-je-przekazać-innej-osobie)
6. [Uruchomienie u siebie i wdrożenie na GitHub Pages](#uruchomienie-u-siebie-i-wdrożenie-na-github-pages)
7. [Jak działa optymalizacja](#jak-działa-optymalizacja)
8. [Bezpieczeństwo i prywatność](#bezpieczeństwo-i-prywatność)
9. [Ograniczenia – co warto wiedzieć](#ograniczenia--co-warto-wiedzieć)
10. [Testy](#testy)

---

## Jak to działa w skrócie

| Krok | Co robisz | Gdzie w aplikacji |
|---|---|---|
| 1 | Dodajesz Mikołajów: adres domowy, godziny pracy, przerwy | **Mikołaje (kierowcy)** |
| 2 | Dodajesz wizyty: ręcznie, z pliku albo ze screenshotów rezerwacji | **Wizyty** |
| 3 | Sprawdzasz adresy (aplikacja szuka ich na mapie) | **Wizyty → Sprawdź wszystkie adresy** |
| 4 | Klikasz **Optymalizuj wszystkie trasy** | **Optymalizacja tras** |
| 5 | Oglądasz trasy na mapie, w razie potrzeby przenosisz wizytę do innego Mikołaja | **Mapa** |
| 6 | Drukujesz harmonogramy albo wysyłasz je na WhatsApp | **Wydruki i eksport** |

Aplikacja **nigdy**:

- nie zmienia godziny ani długości wizyty,
- nie wysyła Mikołaja poza jego godzinami pracy ani w czasie przerwy,
- nie dopuszcza do nakładania się wizyt jednego Mikołaja,
- nie wymyśla adresów, godzin, odległości ani oszczędności.

Jeśli jakiejś wizyty nie da się obsłużyć, zostaje ona **nieprzypisana** (nic nie jest usuwane),
a aplikacja wyjaśnia dlaczego i podpowiada, co można zrobić.

---

## Codzienna praca – krok po kroku

1. Na górze ekranu wybierz **Dzień planu**.
2. **Mikołaje (kierowcy) → Dodaj Mikołaja.** Wpisz imię, adres startu, godziny pracy i ewentualne przerwy.
   Po zapisaniu kliknij **Sprawdź adres**. Jeśli adres pasuje do kilku miejsc, wybierz właściwe na mapie.
3. **Wizyty → Dodaj wizytę** (ręcznie) albo **Dodaj z rezerwacji** (screenshoty lub plik).
4. **Wizyty → Sprawdź wszystkie adresy.** Wizyty z żółtą lub czerwoną plakietką adresu wymagają Twojej decyzji.
5. **Optymalizacja tras → Optymalizuj wszystkie trasy.**
   Jeśli wcześniej rozdzieliłeś wizyty ręcznie, aplikacja zapyta, czy zachować ten podział jako **plan oryginalny**.
   Dzięki temu w **Statystykach** zobaczysz, ile kilometrów i czasu oszczędza plan zoptymalizowany.
6. **Mapa** – każdy Mikołaj ma swój kolor. Kliknij numerek wizyty, aby zobaczyć szczegóły lub przenieść ją do innego Mikołaja.
7. **Wydruki i eksport** – wydruk A4, PDF, obrazek na WhatsApp (PNG), plik dla Excela (CSV).
   Harmonogram zawiera linki **„Otwórz trasę w Google Maps”** – długie trasy są dzielone na kilka linków,
   bo Google Maps przyjmuje ograniczoną liczbę przystanków w jednym linku.

Każdą zmianę można cofnąć przyciskiem **Cofnij** w prawym górnym rogu.

---

## Koszty – aplikacja jest darmowa

Domyślnie wszystko działa **za 0 zł, bez kart i bez kont**:

| Element | Koszt |
|---|---|
| Strona na GitHub Pages | darmowa |
| Mapy, adresy i trasy – OpenStreetMap (OSRM, Nominatim) | darmowe, bez klucza |
| Linki „Otwórz trasę w Google Maps” dla Mikołajów | darmowe (zwykłe linki, bez klucza) |
| Odczyt screenshotów – przez rozmowę z asystentem + import pliku | bez dodatkowych opłat |

Płatne, **opcjonalne** i domyślnie wyłączone:

- **Google Maps w aplikacji** (korki, trochę lepsze adresy) – wymaga konta Google Cloud z podpiętą kartą.
- **Klucz Claude w aplikacji** (odczyt screenshotów bezpośrednio w aplikacji) – płatny za każde użycie.

Jeśli nie wpiszesz żadnego klucza, aplikacja nigdy nie skorzysta z płatnej usługi.

Darmowe serwery OpenStreetMap mają limity uczciwego użycia. Przy kilkudziesięciu wizytach dziennie
to wystarcza. Jeśli serwer chwilowo odmówi, odczekaj minutę i kliknij ponownie.

<details>
<summary>Opcjonalnie: klucz Google Maps (płatne konto, karta wymagana)</summary>

1. Wejdź na <https://console.cloud.google.com/> i utwórz projekt (np. „SantaRoute”), podepnij konto rozliczeniowe.
2. **APIs & Services → Library** – włącz: **Maps JavaScript API**, **Geocoding API**, **Routes API**.
3. **APIs & Services → Credentials → Create credentials → API key.**
4. Ogranicz klucz: **Websites (HTTP referrers)** – adres strony (np. `https://bruclikowy.github.io/*`);
   **API restrictions** – tylko trzy usługi z punktu 2. Warto też ustawić dzienne limity (Quotas).
5. W aplikacji: **Ustawienia → Dostawca map: Google Maps → wklej klucz**.

Działanie z kluczem Google zostało przygotowane według dokumentacji Google, ale nie było testowane na prawdziwym kluczu.
</details>

---

## Odczyt screenshotów rezerwacji

Są dwie drogi:

**A. Za darmo (domyślnie).**
Wrzuć screenshoty do rozmowy z asystentem (Claude). Asystent odczyta dane i przygotuje plik
`.json`. W aplikacji: **Wizyty → Dodaj z rezerwacji → Plik z wizytami** – wybierz ten plik.

**B. Opcjonalnie, płatnie – klucz Claude w aplikacji.**
**Ustawienia → Klucz Claude** (konto na <https://console.anthropic.com/>, płatne za użycie).
Potem **Wizyty → Dodaj z rezerwacji → Screenshoty** – przeciągnij zrzuty ekranu.

W obu przypadkach **nic nie trafia do planu bez Twojego zatwierdzenia**. Pola, których odczyt
jest niepewny, są oznaczone na żółto. Błędy, np. brak godziny, są oznaczone na czerwono.
Duplikaty, czyli ta sama wizyta już w systemie lub dwa razy na screenach, są wykrywane i odznaczane.
Brakujące dane **nie są zgadywane** – musisz je uzupełnić.

### Format pliku importu

CSV (separator `;`, np. z Excela) z kolumnami:
`Klient; Ulica; Kod pocztowy; Miasto; Telefon; Data; Godzina; Czas trwania; Uwagi`

albo JSON:

```json
{
  "visits": [
    {
      "customerName": "Anna Kowalska",
      "street": "ul. Puławska 10",
      "postalCode": "02-515",
      "city": "Warszawa",
      "phone": "501 222 333",
      "date": "2026-12-22",
      "start": "17:30",
      "durationMinutes": 20,
      "notes": "Dwoje dzieci",
      "uncertainFields": ["phone"]
    }
  ]
}
```

---

## Gdzie są dane i jak je przekazać innej osobie

- Wszystkie dane (Mikołaje, wizyty, plany) są zapisywane **automatycznie w przeglądarce** tego komputera.
  Nie ma serwera i nie ma bazy danych w internecie.
- Dane **nie trafiają na GitHub**. Na GitHubie jest tylko sam program.
- Inny komputer lub inna przeglądarka to osobne, puste dane.

**Przekazanie danych drugiej osobie (np. zmiana koordynatora):**

1. **Ustawienia → Pobierz kopię zapasową** – powstaje plik `.json` bez kluczy API.
2. Prześlij plik drugiej osobie bezpiecznym kanałem (zawiera dane klientów).
3. Druga osoba: **Ustawienia → Wczytaj kopię zapasową**.

Nie ma pracy „na żywo” we dwoje. Jedna osoba planuje, potem przekazuje plik.

**Rób kopię zapasową przynajmniej raz dziennie.** Wyczyszczenie danych przeglądarki usuwa też plany.

---

## Uruchomienie u siebie i wdrożenie na GitHub Pages

Wymagany Node.js 22.12+ (zalecany 24).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testy
npm run build      # wersja produkcyjna w katalogu dist/
```

### GitHub Pages

1. Wypchnij repozytorium na GitHub (gałąź `main`).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. Każdy push do `main` uruchamia `.github/workflows/deploy.yml`: testy, budowanie, publikacja.
4. Adres strony: `https://<login>.github.io/<nazwa-repozytorium>/`.

Opcjonalnie domyślny klucz Google można wbudować w stronę: **Settings → Secrets and variables →
Actions → New repository secret** `VITE_GOOGLE_MAPS_API_KEY`. Taki klucz jest widoczny
w kodzie strony, więc **musi** mieć ograniczenie do adresu strony (patrz wyżej). Klucza Claude
nigdy nie wbudowuj – wpisuj go tylko w Ustawieniach.

---

## Jak działa optymalizacja

Ponieważ godziny wizyt są stałe, kolejność wizyt danego Mikołaja wynika z godzin.
Zadanie polega więc na **przydzieleniu wizyt Mikołajom**. Jest to wariant problemu VRPTW
(trasy wielu pojazdów z oknami czasowymi), w którym okna czasowe mają zerową szerokość.

1. Aplikacja pobiera **rzeczywiste czasy i odległości przejazdu po drogach** (Google Routes API
   albo OSRM dla OpenStreetMap). Wyniki są zapamiętywane, żeby nie pytać drugi raz.
2. Buduje graf możliwych przejazdów. Przejazd z wizyty A do wizyty B istnieje tylko wtedy,
   gdy Mikołaj zdąży: koniec A + dojazd + bufor ≤ początek B, z uwzględnieniem przerw i godzin pracy.
3. Rozwiązuje model **programowania całkowitoliczbowego (MIP)** solverem **HiGHS**
   (działa w przeglądarce, w osobnym wątku). Równolegle działa heurystyka zapasowa
   (wstawianie + przesunięcia + zamiany), a wybierany jest lepszy wynik.
4. Każdy wynik jest sprawdzany: nie ma nakładania się wizyt, przekroczenia godzin pracy ani wizyt w przerwie.

Tryby:

| Tryb | Limit czasu | Cel |
|---|---|---|
| Szybka | 5 s | najkrótszy czas jazdy |
| Zrównoważona (zalecana) | 20 s | najkrótszy czas jazdy + unikanie przeciążenia jednego Mikołaja |
| Najwyższa jakość | 60 s | jak wyżej, dłuższe szukanie |
| Najkrótszy dystans | 20 s | najmniej kilometrów |

Przy małych dniach (do ~50 wizyt) solver zwykle **dowodzi optymalności**, co widać na plakietce
„Optymalność udowodniona”. Przy bardzo dużych dniach aplikacja ogranicza liczbę rozważanych
połączeń i uczciwie pisze „najlepszy znaleziony”.

---

## Bezpieczeństwo i prywatność

- Strona ma `noindex` i `robots.txt`, więc wyszukiwarki jej nie indeksują.
- Wersja produkcyjna ma politykę **Content-Security-Policy**. Strona może łączyć się tylko z Google Maps,
  OpenStreetMap (mapa, OSRM, Nominatim) i API Claude.
- Klucze API są przechowywane tylko w przeglądarce koordynatora. Nie trafiają do repozytorium
  ani do kopii zapasowej.
- Dane klientów nie są wysyłane nigdzie poza: dostawcą map (adresy, w celu znalezienia
  ich na mapie i policzenia trasy) oraz – tylko jeśli używasz odczytu w aplikacji – API Claude (screenshoty).
- **Repozytorium nie jest miejscem na dane klientów.** Nie commituj kopii zapasowych ani plików importu
  (`.gitignore` blokuje typowe nazwy, ale zachowaj ostrożność).
- **Ochrona dostępu:** GitHub Pages nie obsługuje haseł. Ochroną jest to, że dane leżą tylko
  w przeglądarce koordynatora. Osoba, która zna adres strony, zobaczy pustą aplikację, a nie Twoje dane.
  Jeśli komputer jest współdzielony, korzystaj z osobnego konta systemu lub profilu przeglądarki.

---

## Ograniczenia – co warto wiedzieć

- **Korki** – tylko z Google Maps i tylko dla **przyszłych** dni (Google prognozuje
  na podstawie historii). Dla OpenStreetMap czasy są standardowe, bez korków.
- **Darmowe serwery OpenStreetMap** (OSRM, Nominatim) mają limity. Przy wielu zapytaniach naraz
  mogą chwilowo odmawiać – aplikacja wtedy prosi o ponowienie.
- **Paliwo i pieniądze** są liczone tylko, gdy podasz spalanie (w Ustawieniach lub na karcie
  Mikołaja) i cenę paliwa. To szacunki, nie pomiar.
- **Dane w jednej przeglądarce** – patrz [przekazywanie danych](#gdzie-są-dane-i-jak-je-przekazać-innej-osobie).
- Kolejności wizyt nie da się przeciągać, bo wynika z godzin ustalonych z klientami.
  Ręcznie możesz przenieść wizytę do innego Mikołaja.

---

## Testy

```bash
npm test
```

Testy obejmują między innymi:

- porównanie optymalizatora z przeszukaniem wszystkich możliwości (małe przypadki),
- przestrzeganie godzin pracy, przerw i przypisania „na sztywno” do Mikołaja,
- wyjaśnienia dla wizyt, które się nie mieszczą,
- duży przypadek: 200 wizyt i 6 Mikołajów,
- import (brak zgadywania danych, duplikaty, CSV z polskimi nagłówkami),
- dzielenie linków Google Maps,
- brak oszczędności paliwa i pieniędzy bez danych,
- eksport CSV oraz brak kluczy API w kopii zapasowej.

Testy optymalizatora używają **syntetycznej** sieci dróg (wyłącznie w testach). Aplikacja zawsze
używa rzeczywistych danych od dostawcy map.
