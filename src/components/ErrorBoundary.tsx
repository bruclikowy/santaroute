import { Component, type ReactNode } from 'react'

// Zamiast technicznego błędu pokazujemy zrozumiały komunikat. Dane są bezpieczne w przeglądarce.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.error(error)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto mt-24 max-w-lg rounded-2xl border border-line bg-white p-8 text-center shadow-card">
        <h1 className="text-2xl font-bold">Coś poszło nie tak</h1>
        <p className="mt-3 text-ink-2">Wystąpił nieoczekiwany błąd ekranu. Twoje dane są zapisane w przeglądarce i nic nie zginęło.</p>
        <button className="mt-6 h-12 rounded-xl bg-navy px-6 font-semibold text-white" onClick={() => location.reload()}>
          Odśwież stronę
        </button>
      </div>
    )
  }
}
