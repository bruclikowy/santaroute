# SantaRoute – planowanie tras Mikołajów

Aplikacja dla koordynatora, który 24 grudnia rozsyła kilku Mikołajów (kierowców) na wizyty u klientów.
Godziny wizyt są **ustalone z klientami i nigdy nie są zmieniane**. Każda wizyta może trwać inaczej.
Aplikacja decyduje tylko, **który Mikołaj jedzie na którą wizytę**, tak aby wszyscy razem jeździli jak najkrócej.

Strona: <https://bruclikowy.github.io/santaroute/>

Aplikacja jest po polsku, działa w przeglądarce i jest **całkowicie darmowa**: bez kluczy, kont i kart.

---

## Spis treści

1. [Jak to działa w skrócie](#jak-to-działa-w-skrócie)
2. [Codzienna praca – krok po kroku](#codzienna-praca--krok-po-kroku)
   - [Zamówienia online (strona dla klientów)](#zamówienia-online-strona-dla-klientów)
3. [Wizyty ze screenshotów rezerwacji](#wizyty-ze-screenshotów-rezerwacji)
4. [Gdzie są dane i jak je przekazać innej osobie](#gdzie-są-dane-i-jak-je-przekazać-innej-osobie)
5. [Uruchomienie u siebie i wdrożenie (Cloudflare + GitHub Pages)](#uruchomienie-u-siebie-i-wdrożenie-cloudflare--github-pages)
6. [Jak działa optymalizacja](#jak-działa-optymalizacja)
7. [Bezpieczeństwo i prywatność](#bezpieczeństwo-i-prywatność)
8. [Ograniczenia](#ograniczenia)
9. [Testy](#testy)

---

## Jak to działa w skrócie

| Krok | Co robisz | Gdzie w aplikacji |
|---|---|---|
| 1 | Dodajesz Mikołajów: adres domowy, godziny pracy, przerwy | **Mikołaje (kierowcy)** |
| 2 | Dodajesz wizyty: ręcznie albo z pliku | **Wizyty** |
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

1. Dzień planu jest ustawiony na **24 grudnia** (można go zmienić na górze ekranu).
2. **Mikołaje (kierowcy) → Dodaj Mikołaja.** Wpisz imię, adres startu, godziny pracy i ewentualne przerwy.
   Po zapisaniu kliknij **Sprawdź adres**. Jeśli adres pasuje do kilku miejsc, wybierz właściwe na mapie.
3. **Wizyty → Dodaj wizytę** (ręcznie) albo **Wczytaj plik z wizytami**.
   Przy każdej wizycie podaj godzinę rozpoczęcia i **czas trwania tej wizyty**
   (albo godzinę zakończenia – czas policzy się sam).
4. **Wizyty → Sprawdź wszystkie adresy.** Wizyty z żółtą lub czerwoną plakietką adresu wymagają Twojej decyzji.
5. **Optymalizacja tras → Optymalizuj wszystkie trasy.**
   Jeśli wcześniej rozdzieliłeś wizyty ręcznie, aplikacja zapyta, czy zachować ten podział jako **plan oryginalny**.
   Dzięki temu w **Statystykach** zobaczysz, ile kilometrów i czasu oszczędza plan zoptymalizowany.
6. **Mapa** – każdy Mikołaj ma swój kolor. Kliknij numerek wizyty, aby zobaczyć szczegóły lub przenieść ją do innego Mikołaja.
7. **Wydruki i eksport** – wydruk A4, PDF, obrazek na WhatsApp (PNG), plik dla Excela (CSV).
   Harmonogram zawiera linki **„Otwórz trasę w Google Maps”** (zwykłe, darmowe linki do nawigacji w telefonie).
   Długie trasy są dzielone na kilka linków, bo Google Maps przyjmuje ograniczoną liczbę przystanków w jednym linku.

Każdą zmianę można cofnąć przyciskiem **Cofnij** w prawym górnym rogu.

---

## Sprawdź wizytę (rozmowa przez telefon)

Zakładka **Sprawdź wizytę**: klient dzwoni, a koordynator sprawdza, czy wizyta zmieści się w grafiku.

1. Wpisz adres, godzinę, której chce klient, i czas trwania. Kliknij **Sprawdź**. Gdy adres pasuje do kilku miejsc, wskaż właściwe na mapie.
2. **Tak – pasuje**: lista Mikołajów, u których wizyta mieści się bez przesuwania innych wizyt (najmniej dodatkowej jazdy na górze).
3. **Nie da się**: aplikacja sprawdza, czy pomoże przeniesienie jednej wizyty do innego Mikołaja (godziny bez zmian), i pokazuje powód przy każdym Mikołaju.
4. **Inne godziny tego dnia** (co 15 min, najbliższe godzinie klienta pierwsze) – adresu nie da się zmienić, godzinę można uzgodnić z klientem.
5. Wpisz nazwisko klienta (i telefon) i kliknij **Dodaj wizytę** albo wybraną godzinę – wizyta trafia od razu do wskazanego Mikołaja. Potem trasy przeliczają się automatycznie; dodana wizyta ma pierwszeństwo i nie wypadnie z planu.

Sprawdzanie korzysta z aktywnego planu dnia, więc najpierw trzeba zaplanować trasy.

## Zamówienia online (strona dla klientów)

Klienci zamawiają wizyty na stronie zamówień (osobny projekt, prywatne repozytorium `mikolaje-web`,
działa na Cloudflare). SantaRoute jest panelem koordynatora dla tych zamówień:

1. **Ustawienia → Zamówienia online:** wpisz adres strony zamówień (np. `https://mikolaje.twoja-nazwa.workers.dev`).
2. Zakładka **Zamówienia online:** zaloguj się hasłem koordynatora (`ADMIN_PASSWORD` z Cloudflare).
   Hasło nie jest zapisywane; sesja trwa 12 godzin. Liczba przy zakładce = zamówienia do decyzji.
3. **Zatwierdź:** wybierz godzinę przyjazdu z okna klienta. Przycisk „Sprawdź, czy zmieści się w trasach”
   pokazuje, które godziny pasują do obecnego planu i u którego Mikołaja.
   Zatwierdzona wizyta od razu pojawia się w **Wizytach** (źródło „zamówienie online”) i trafia do optymalizacji.
4. **Odrzuć** (z wiadomością dla klienta) – zamówienie nie trafia do tras.
5. **Klient zmienił zamówienie** (termin, adres, usługi): wizyta zostaje wg zatwierdzonej wersji, aż
   wybierzesz „Przyjmij zmianę” albo „Nie przyjmuj zmiany”.
6. **Odwołaj wizytę** albo anulowanie przez klienta – wizyta dostaje status „anulowana” i wypada z tras.

Zamówienia odświeżają się co minutę. Jedynym źródłem zamówień jest baza strony zamówień – termin,
adres i odwołanie zmieniaj w zakładce „Zamówienia online”, nie w Wizytach. Mikołaj przypisany na sztywno
i uwagi wewnętrzne w wizycie zostają przy aktualizacji zamówienia.

Wersja na GitHub Pages pozwala łączyć się z adresami `*.workers.dev`. Po wdrożeniu strony zamówień
ustaw w repozytorium zmienną `ONLINE_API_ORIGIN` (Settings → Secrets and variables → Actions → Variables)
na dokładny adres, żeby zawęzić to do jednej strony.

## Linki dla Mikołajów (harmonogram na telefon)

W zakładce **Mikołaje** każda karta ma sekcję „Link do harmonogramu”:

1. **Utwórz link** – link kopiuje się do schowka. Wyślij go Mikołajowi (przycisk **SMS** otwiera wiadomość).
2. Mikołaj otwiera link na telefonie – bez logowania widzi **tylko swoje** wizyty: godziny od–do, klienta,
   adres (przycisk „Nawiguj”), telefon (przycisk „Zadzwoń”) i uwagi z zamówienia. Uwag wewnętrznych nie widzi.
3. Każda zmiana tras lub wizyt wysyła się sama po kilku sekundach. Warunek: SantaRoute jest otwarte
   i jesteś zalogowany w „Zamówienia online” (harmonogramy idą przez ten sam serwer).
4. **Nowy link** – stary przestaje działać. **Unieważnij** – Mikołaj od razu traci dostęp.

Harmonogram jest szyfrowany w SantaRoute kluczem, który jest tylko w linku – serwer przechowuje sam szyfrogram.
Linki są zapisane w tej przeglądarce (nie w kopii zapasowej). Po przeniesieniu SantaRoute na inny komputer
lub adres utwórz linki od nowa.

## Na telefonie

SantaRoute działa na telefonie: menu jest pod przyciskiem ☰ i na dolnym pasku (Pulpit, Wizyty, Zamówienia,
Mikołaje, Więcej). Tabele (wizyty, import, statystyki, harmonogramy) na wąskim ekranie zamieniają się w karty.

## Filtrowanie wizyt według Mikołaja

Na liście wizyt kliknij nagłówek kolumny **Mikołaj** (ikona lejka). Otworzy się lista z wyszukiwaniem: zaznacz jednego lub kilku Mikołajów albo „Bez Mikołaja”. Przy jednym zaznaczonym Mikołaju pojawia się przycisk do jego trasy (PDF, obrazek, Excel).

## Szczegóły wizyty

Na liście wizyt kliknij godzinę (strzałka ▸ „szczegóły”), żeby rozwinąć wizytę: telefon (klikalny), adres z linkiem do Google Maps, uwagi, który Mikołaj jedzie, skąd przyjeżdża, ile trwa dojazd, o której wyjeżdża i jest na miejscu, dokąd jedzie potem, ostrzeżenia. Przycisk „Rozwiń wszystkie” otwiera wszystkie naraz.

## Gdzie są Mikołaje

Zakładka **Mikołaje (kierowcy)** → widok **„Gdzie są o danej godzinie”**: przesuń suwak godziny (albo kliknij „Teraz” w dniu planu), a zobaczysz, co robi każdy Mikołaj – u klienta, w drodze (dokąd i kiedy dojedzie), czeka, przerwa, w domu. Obok mapa z pozycjami i oś dnia każdego Mikołaja (jazda, wizyty, czekanie, przerwy). To plan, a nie śledzenie GPS.

## Zapas czasu na korki

Ustawienia → **Zapas czasu na korki**: procent doliczany do każdego przejazdu (np. 25% = przejazd 20 min liczony jako 25 min) i stałe minuty na przejazd. Są gotowe przyciski: bez zapasu, mały (+15%), Wigilia (+25% i 3 min), duże korki (+40% i 5 min). Zapas działa w optymalizacji, sprawdzaniu tras, „Sprawdź wizytę” i harmonogramach (wcześniejsze wyjazdy). Statystyki kilometrów i czasu jazdy pokazują czas bez zapasu. Po zmianie zapasu plan przelicza się automatycznie.

## Nowe wizyty spływają do 24 grudnia

Plan nie jest zamrożony. Gdy po pierwszej optymalizacji dochodzą nowe rezerwacje (albo zmienia się godzina, adres lub czas trwania wizyty, albo godziny pracy Mikołaja):

1. U góry ekranu pojawia się pasek **„Od ostatniego przeliczenia: …”** z liczbą nowych, zmienionych i usuniętych wizyt.
2. Jeśli aktywny jest plan zoptymalizowany, trasy **przeliczają się same** po kilku sekundach (można to wyłączyć w Ustawieniach). Można też kliknąć **„Przelicz trasy teraz”**.
3. Każda wizyta może przy tym przejść do innego Mikołaja, ale tylko wtedy, gdy skraca to jazdę o więcej niż **próg zmiany** (domyślnie 3 min, Ustawienia). Dzięki temu trasy nie „skaczą” bez potrzeby. Próg 0 = zawsze najkrótsze trasy.
4. Wcześniej przyjęta wizyta ma pierwszeństwo: nowa rezerwacja nigdy nie wypchnie z planu wizyty, która już miała Mikołaja.
5. Na stronie **Optymalizacja tras** karta **„Ostatnie przeliczenie – co się zmieniło”** pokazuje: kto dostał nową wizytę, które wizyty zmieniły Mikołaja (od kogo → do kogo) i które się nie mieszczą. Dla każdej niemieszczącej się wizyty jest powód przy każdym Mikołaju (nakładanie się godzin, za mało czasu na dojazd, godziny pracy, przerwa).

Plan oryginalny (ręczny) nigdy nie jest przeliczany automatycznie.

## Dane testowe

Ustawienia → **Dane testowe (losowe)**: wpisz liczbę Mikołajów i wizyt (np. 15 i 160) i kliknij **Wygeneruj**. Powstają losowi Mikołajowie (różne godziny pracy, przerwy, miejsca startu) i losowe wizyty na wybrany dzień (różne godziny i czasy trwania) w Warszawie i okolicach (Piaseczno, Pruszków, Legionowo, Marki, Ząbki, Łomianki, Józefów, Otwock…). Punkty na mapie są losowane w dzielnicach, więc adresy są tylko orientacyjne; wszystko jest oznaczone „(test)” i można to usunąć jednym przyciskiem. Przy 160 wizytach i 15 Mikołajach optymalizacja trwa zwykle 20–60 s (większość to pobranie czasów przejazdu z OSRM).

## Wizyty ze screenshotów rezerwacji

Wrzuć screenshoty do rozmowy z asystentem. Asystent odczyta dane i przygotuje plik `.json`.
W aplikacji: **Wizyty → Wczytaj plik z wizytami** – wybierz ten plik.

**Nic nie trafia do planu bez Twojego zatwierdzenia.** Pola, których odczyt jest niepewny, są oznaczone na żółto.
Błędy, np. brak godziny, są oznaczone na czerwono. Duplikaty, czyli ta sama wizyta już w systemie
lub dwa razy w pliku, są wykrywane i odznaczane. Brakujące dane **nie są zgadywane** – musisz je uzupełnić.

### Format pliku

CSV (separator `;`, np. z Excela) z kolumnami:
`Klient; Ulica; Kod pocztowy; Miasto; Telefon; Data; Godzina; Czas trwania; Uwagi`
(zamiast „Czas trwania” może być kolumna „Koniec” z godziną zakończenia)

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
      "date": "2026-12-24",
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

**Przekazanie danych drugiej osobie:**

1. **Ustawienia → Pobierz kopię zapasową** – powstaje plik `.json`.
2. Prześlij plik drugiej osobie bezpiecznym kanałem (zawiera dane klientów).
3. Druga osoba: **Ustawienia → Wczytaj kopię zapasową**.

Nie ma pracy „na żywo” we dwoje. Jedna osoba planuje, potem przekazuje plik.

**Rób kopię zapasową przynajmniej raz dziennie.** Wyczyszczenie danych przeglądarki usuwa też plany.

---

## Uruchomienie u siebie i wdrożenie (Cloudflare + GitHub Pages)

Wymagany Node.js 22.12+ (zalecany 24).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testy
npm run build      # wersja produkcyjna w katalogu dist/
```

**Główny adres: Cloudflare** – `https://santaroute.mikolaje-web.workers.dev` (darmowy plan, same pliki
statyczne, bez bazy). Wdrożenie: `npx wrangler login` (raz), potem `npm run deploy:cf`.
Na Cloudflare działają też nagłówki bezpieczeństwa z `public/_headers`.

**Zapas: GitHub Pages** – każdy push do gałęzi `main` uruchamia `.github/workflows/deploy.yml`: testy,
budowanie i publikację na `https://bruclikowy.github.io/santaroute/` (adres serwera zamówień: zmienna repozytorium `ONLINE_API_ORIGIN`). Gdyby Cloudflare nie działał, ten adres
zostaje. Dane w przeglądarce są osobne dla każdego adresu – przenieś je kopią zapasową
(Wydruki i eksport → „Kopia zapasowa wszystkich danych”, potem Ustawienia → „Wczytaj kopię zapasową” pod nowym adresem).

Działające wersje są oznaczone na GitHubie tagami (np. `v-przed-poprawkami-2026-12-17`) –
w razie problemu można wrócić: `git checkout <tag>` i wdrożyć ponownie.

---

## Jak działa optymalizacja

Ponieważ godziny wizyt są stałe, kolejność wizyt danego Mikołaja wynika z godzin.
Zadanie polega więc na **przydzieleniu wizyt Mikołajom**. Jest to wariant problemu VRPTW
(trasy wielu pojazdów z oknami czasowymi), w którym okna czasowe mają zerową szerokość.

1. Aplikacja pobiera **rzeczywiste czasy i odległości przejazdu po drogach** z darmowego serwera OSRM
   (OpenStreetMap). Wyniki są zapamiętywane, żeby nie pytać drugi raz.
2. Buduje graf możliwych przejazdów. Przejazd z wizyty A do wizyty B istnieje tylko wtedy,
   gdy Mikołaj zdąży: koniec A + dojazd + bufor ≤ początek B, z uwzględnieniem przerw i godzin pracy.
   Koniec wizyty = jej godzina rozpoczęcia + jej własny czas trwania.
3. Rozwiązuje model **programowania całkowitoliczbowego (MIP)** solverem **HiGHS**
   (działa w przeglądarce, w osobnym wątku). Równolegle działa heurystyka zapasowa
   (wstawianie + przesunięcia + zamiany), a wybierany jest lepszy wynik.
4. Każdy wynik jest sprawdzany: nie ma nakładania się wizyt, przekroczenia godzin pracy ani wizyt w przerwie.

Cel w każdym trybie: **najpierw jak najwięcej wizyt w grafiku**, potem **jak najmniej czasu w samochodzie**. Kilometry i paliwo się nie liczą.

| Tryb | Limit czasu | Cel |
|---|---|---|
| Najwięcej wizyt, najmniej jazdy (zalecana) | 60 s | max liczba wizyt, potem min łączny czas jazdy |
| Zrównoważona (poprzednio zalecana) | 20 s | max liczba wizyt, czas jazdy + żaden Mikołaj nie jeździ dużo więcej niż inni |
| Szybki podgląd | 5 s | to samo co zalecana, krótsze szukanie |

Przy małych dniach (do ~50 wizyt) solver zwykle **dowodzi optymalności**, co widać na plakietce
„Optymalność udowodniona”. Przy bardzo dużych dniach aplikacja pisze uczciwie „najlepszy znaleziony”.

---

## Bezpieczeństwo i prywatność

- Strona ma `noindex` i `robots.txt`, więc wyszukiwarki jej nie indeksują.
- Wersja produkcyjna ma politykę **Content-Security-Policy**: strona może łączyć się tylko
  z darmowymi serwerami OpenStreetMap (mapa, OSRM, Nominatim).
- Dane klientów nie są wysyłane nigdzie poza serwerami OpenStreetMap (adresy – w celu znalezienia
  ich na mapie, współrzędne – w celu policzenia trasy). Wyjątek: zamówienia online – SantaRoute
  pobiera je ze strony zamówień (Cloudflare) i wysyła tam decyzje koordynatora.
- Sesja zamówień online jest zapisana w przeglądarce (12 godzin), ale nie trafia do kopii zapasowych.
- **Repozytorium nie jest miejscem na dane klientów.** Nie commituj kopii zapasowych ani plików importu.
- **Ochrona dostępu:** GitHub Pages nie obsługuje haseł. Ochroną jest to, że dane leżą tylko
  w przeglądarce koordynatora. Osoba, która zna adres strony, zobaczy pustą aplikację, a nie Twoje dane.

---

## Ograniczenia

- **Brak korków** – czasy przejazdu są standardowe (OpenStreetMap nie prognozuje ruchu). Dlatego ustaw zapas na korki w Ustawieniach (np. „Wigilia”).
  W Wigilię warto ustawić większy bufor w **Ustawieniach** (np. 10 minut).
- **Darmowe serwery OpenStreetMap** mają limity uczciwego użycia. Przy kilkudziesięciu wizytach to wystarcza.
  Jeśli serwer chwilowo odmówi, odczekaj minutę i kliknij ponownie.
- **Paliwo i pieniądze** są liczone tylko, gdy podasz spalanie i cenę paliwa. To szacunki, nie pomiar.
- **Dane w jednej przeglądarce** – patrz [przekazywanie danych](#gdzie-są-dane-i-jak-je-przekazać-innej-osobie).
- Kolejności wizyt nie da się przeciągać, bo wynika z godzin ustalonych z klientami.
  Ręcznie możesz przenieść wizytę do innego Mikołaja.

---

## Testy

```bash
npm test
```

Testy obejmują między innymi: porównanie optymalizatora z przeszukaniem wszystkich możliwości,
godziny pracy, przerwy, przypisanie „na sztywno”, wyjaśnienia dla wizyt, które się nie mieszczą,
duży przypadek (200 wizyt, 6 Mikołajów), import (brak zgadywania danych, duplikaty, CSV),
dzielenie linków nawigacji, brak oszczędności paliwa bez danych oraz eksport CSV.

Testy optymalizatora używają **syntetycznej** sieci dróg (wyłącznie w testach). Aplikacja zawsze
używa rzeczywistych danych od OpenStreetMap.
