// Web Worker: uruchamia solver HiGHS (WebAssembly) poza głównym wątkiem, by interfejs nie zamarzał.
import loadHighs from 'highs'
import wasmUrl from 'highs/runtime?url'
import type { TravelEntry, OptimizationMode } from '../types'
import type { Problem } from '../routing/problem'
import { travelKey, type TravelMode } from '../routing/travel'
import { coordKey } from '../routing/geo'
import { solve, type HighsLike } from './solve'

export type WorkerRequest = {
  problem: Problem
  entries: [string, TravelEntry][]
  travelMode: TravelMode
  pairs: string[] | null
  candidateArcsOnly: boolean
  mode: OptimizationMode
  previous?: Record<string, string | null>
  changePenaltySec?: number
}

let highsPromise: Promise<HighsLike | null> | null = null
function getHighs() {
  highsPromise ??= loadHighs({ locateFile: () => wasmUrl })
    .then((h) => h as unknown as HighsLike)
    .catch(() => null)
  return highsPromise
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  try {
    const map = new Map(req.entries)
    const lookup = (from: { lat: number; lng: number }, to: { lat: number; lng: number }, depart: number) => {
      if (coordKey(from) === coordKey(to)) return { seconds: 0, meters: 0, traffic: req.travelMode.traffic, provider: req.travelMode.provider, fetchedAt: Date.now() }
      return map.get(travelKey(from, to, depart, req.travelMode))
    }
    self.postMessage({ type: 'progress', message: 'Uruchamianie solvera…' })
    const highs = await getHighs()
    const out = solve({
      problem: req.problem,
      lookup,
      candidatePairs: req.pairs ? new Set(req.pairs) : undefined,
      candidateArcsOnly: req.candidateArcsOnly,
      mode: req.mode,
      traffic: req.travelMode.traffic,
      highs,
      previous: req.previous,
      changePenaltySec: req.changePenaltySec,
      onProgress: (message) => self.postMessage({ type: 'progress', message }),
    })
    self.postMessage({ type: 'done', result: out })
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
