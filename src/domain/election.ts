import type { Answers, Ballot, Catalog, NominationResult } from './types'
import { sorted } from './types'

export function mergeAnswers(previous: Answers, draft: Answers): Answers {
  return { ...previous, ...draft }
}

export function publicCatalog(catalog: Catalog): Catalog {
  return {
    revision: catalog.revision,
    nominations: Object.fromEntries(sorted(catalog.nominations).filter(n => !n.archived).map(n => [n.id, {
      ...n,
      nominees: Object.fromEntries(sorted(n.nominees).filter(p => !p.archived).map(p => [p.id, { ...p }])),
    }])),
  }
}

export function tally(catalog: Catalog, ballots: Ballot[], overrides: Record<string, string> = {}): NominationResult[] {
  return sorted(catalog.nominations).filter(n => !n.archived).map(n => {
    const counts: Record<string, number> = {}
    const archivedVotes: Record<string, number> = {}
    let valid = 0, skipped = 0, unanswered = 0, archived = 0
    for (const ballot of ballots) {
      const answer = ballot.answers[n.id]
      if (answer === undefined) unanswered++
      else if (answer === null) skipped++
      else if (!n.nominees[answer] || n.nominees[answer].archived) {
        archived++
        archivedVotes[answer] = (archivedVotes[answer] || 0) + 1
      } else {
        valid++
        counts[answer] = (counts[answer] || 0) + 1
      }
    }
    const rows = sorted(n.nominees).filter(p => !p.archived).map(p => ({
      id: p.id, name: p.name, photo: p.photo, votes: counts[p.id] || 0,
      percent: valid ? (counts[p.id] || 0) / valid * 100 : 0, rank: 0,
    })).sort((a, b) => b.votes - a.votes)
    const top = rows[0]?.votes || 0
    const tiedLeaders = top ? rows.filter(r => r.votes === top).map(r => r.id) : []
    const requested = overrides[n.id]
    const override = tiedLeaders.length > 1 && tiedLeaders.includes(requested) ? requested : null
    if (override) rows.sort((a, b) => Number(b.id === override) - Number(a.id === override) || b.votes - a.votes)
    let lastVotes = -1, lastRank = 0
    rows.forEach((row, i) => {
      if (row.votes === 0) return
      const forcedBoundary = override !== null && i === 1
      row.rank = row.votes === lastVotes && !forcedBoundary ? lastRank : i + 1
      lastVotes = row.votes
      lastRank = row.rank
    })
    return { id: n.id, title: n.title, description: n.description, rows, valid, skipped, unanswered, archived, archivedVotes, tiedLeaders, override }
  })
}
