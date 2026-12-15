// Odczyt rezerwacji ze screenshotów przez Claude API (model z obsługą obrazów).
// Klucz API wpisuje koordynator w Ustawieniach; jest przechowywany tylko w tej przeglądarce
// i wysyłany wyłącznie do api.anthropic.com.
import Anthropic from '@anthropic-ai/sdk'
import type { RawBooking } from './draft'

const FIELD = { type: ['string', 'null'] }

const SCHEMA = {
  type: 'object',
  properties: {
    bookings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          customerName: FIELD,
          street: { ...FIELD, description: 'Ulica z numerem domu/mieszkania, dokładnie jak na obrazie' },
          postalCode: FIELD,
          city: FIELD,
          phone: FIELD,
          date: { ...FIELD, description: 'Data wizyty w formacie YYYY-MM-DD, tylko jeśli widoczna' },
          start: { ...FIELD, description: 'Godzina rozpoczęcia HH:MM' },
          end: { ...FIELD, description: 'Godzina zakończenia HH:MM, jeśli widoczna' },
          durationMinutes: { type: ['integer', 'null'] },
          notes: { ...FIELD, description: 'Inne informacje z rezerwacji (np. imiona dzieci, prezenty, uwagi)' },
          uncertainFields: {
            type: 'array',
            items: { type: 'string', enum: ['customerName', 'street', 'postalCode', 'city', 'phone', 'date', 'start', 'end', 'duration', 'notes'] },
          },
          confidence: { type: 'number', description: 'Pewność odczytu całego rekordu 0–1' },
        },
        required: ['customerName', 'street', 'postalCode', 'city', 'phone', 'date', 'start', 'end', 'durationMinutes', 'notes', 'uncertainFields', 'confidence'],
        additionalProperties: false,
      },
    },
    imageProblems: { type: ['string', 'null'], description: 'Opis problemów z obrazem (nieczytelny, ucięty), po polsku' },
  },
  required: ['bookings', 'imageProblems'],
  additionalProperties: false,
}

const SYSTEM = `Odczytujesz rezerwacje wizyt Świętego Mikołaja ze zrzutów ekranu (kalendarze, systemy rezerwacji, wiadomości).
Zasady bezwzględne:
- Przepisuj wyłącznie to, co jest widoczne na obrazie. Niczego nie wymyślaj ani nie uzupełniaj z domysłu.
- Jeśli pole nie jest widoczne – wpisz null. Jeśli jest widoczne, ale nieczytelne lub niejednoznaczne – wpisz najlepszy odczyt i dodaj nazwę pola do uncertainFields.
- Nie zmieniaj godzin. Godziny w formacie 24h HH:MM. Daty w formacie YYYY-MM-DD; rok tylko, jeśli jest widoczny lub jednoznacznie wynika z obrazu – w przeciwnym razie zostaw datę w formie z obrazu (np. "22.12") i oznacz pole date jako niepewne.
- Jedna rezerwacja = jeden element listy. Nie duplikuj rezerwacji widocznych kilka razy na tym samym obrazie.
- Kod pocztowy w formacie 00-000. Miasto osobno od ulicy.
- Nie pomijaj rezerwacji tylko dlatego, że brakuje części danych.`

export type ImageInput = { name: string; mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; base64: string }

export class ExtractionError extends Error {
  userMessage: string
  constructor(m: string) {
    super(m)
    this.userMessage = m
  }
}

export async function extractFromImage(apiKey: string, model: string, image: ImageInput, planDate: string): Promise<{ bookings: RawBooking[]; problems: string | null }> {
  if (!apiKey.trim()) throw new ExtractionError('Brak klucza Claude API. Wpisz go w Ustawieniach albo zaimportuj plik z wizytami.')
  const client = new Anthropic({ apiKey: apiKey.trim(), dangerouslyAllowBrowser: true, maxRetries: 2 })
  let response
  try {
    response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } },
            { type: 'text', text: `Odczytaj wszystkie rezerwacje z tego obrazu (plik: ${image.name}). Planowany dzień wizyt to ${planDate} – użyj go tylko do ustalenia roku, nie wpisuj daty, której nie widać.` },
          ],
        },
      ],
    } as never)
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ExtractionError('Nieprawidłowy klucz Claude API. Sprawdź go w Ustawieniach.')
    if (e instanceof Anthropic.PermissionDeniedError) throw new ExtractionError('Klucz Claude API nie ma dostępu do tego modelu.')
    if (e instanceof Anthropic.RateLimitError) throw new ExtractionError('Przekroczono limit zapytań Claude API. Odczekaj chwilę i spróbuj ponownie.')
    if (e instanceof Anthropic.BadRequestError) throw new ExtractionError('Claude API odrzuciło obraz (może jest za duży lub w złym formacie).')
    if (e instanceof Anthropic.APIConnectionError) throw new ExtractionError('Brak połączenia z Claude API. Sprawdź internet.')
    if (e instanceof Anthropic.APIError) throw new ExtractionError(`Błąd Claude API (${e.status ?? 'nieznany'}). Spróbuj ponownie.`)
    throw new ExtractionError('Nie udało się wysłać obrazu do Claude API.')
  }
  const msg = response as unknown as { stop_reason: string; content: { type: string; text?: string }[] }
  if (msg.stop_reason === 'refusal') throw new ExtractionError('Model odmówił odczytu tego obrazu. Wpisz wizyty ręcznie.')
  if (msg.stop_reason === 'max_tokens') throw new ExtractionError('Obraz zawiera zbyt wiele danych naraz – podziel go na mniejsze screeny.')
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
  try {
    const data = JSON.parse(text) as { bookings: RawBooking[]; imageProblems: string | null }
    return { bookings: data.bookings.map((b) => ({ ...b, sourceImage: image.name })), problems: data.imageProblems }
  } catch {
    throw new ExtractionError('Nie udało się odczytać odpowiedzi modelu. Spróbuj ponownie.')
  }
}

/** Zmniejsza duże zdjęcia (oszczędność i limity API), zwraca base64. */
export async function fileToImageInput(file: File): Promise<ImageInput> {
  const okTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
  if (!okTypes.includes(file.type)) throw new ExtractionError(`Plik „${file.name}” nie jest obrazem PNG/JPG/WEBP.`)
  const bmp = await createImageBitmap(file)
  const maxSide = 2000
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const dataUrl = canvas.toDataURL('image/png')
  return { name: file.name, mediaType: 'image/png', base64: dataUrl.split(',')[1] }
}

/** Skrót obrazu – do wykrywania dwukrotnie wgranych tych samych screenów. */
export async function hashFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const h = await crypto.subtle.digest('SHA-256', buf)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
