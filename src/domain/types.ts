export interface Nominee {
  id: string
  name: string
  note: string
  photo: string
  order: number
  archived: boolean
}

export interface Nomination {
  id: string
  title: string
  description: string
  order: number
  archived: boolean
  nominees: Record<string, Nominee>
}

export interface Catalog {
  revision: number
  nominations: Record<string, Nomination>
}

export type Answers = Record<string, string | null>
export interface Ballot {
  uid: string
  version: number
  updatedAt: number
  answers: Answers
}

export interface Settings {
  open: boolean
  closedAt: number | null
}

export interface RankedRow {
  id: string
  name: string
  photo: string
  votes: number
  percent: number
  rank: number
}

export interface NominationResult {
  id: string
  title: string
  description: string
  rows: RankedRow[]
  valid: number
  skipped: number
  unanswered: number
  archived: number
  archivedVotes: Record<string, number>
  tiedLeaders: string[]
  override: string | null
}

export const sorted = <T extends { order: number; id: string }>(items: Record<string, T>): T[] =>
  Object.values(items).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
