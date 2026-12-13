import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import data from '../data/fr-16.json'

export type ImportCase = typeof data.cases[number]
export type Product = { id: number; name: string; price: number | string; description: string; imageUrl: string; category_id: number }
export const api = 'http://localhost:3000/api'

// The templates have one physical line per record. Preserve quoted commas.
export function prepare(item: ImportCase, browser: string) {
  const run = [browser, item.id, randomUUID()].join('-')
  const render = (s: string) => s.replaceAll(data.placeholder, run)
  const csv = render(readFileSync(join('data', item.fixture), 'utf8'))
  const [header, ...lines] = csv.trimEnd().split(/\r?\n/)
  if (lines.length !== item.inputRows) throw Error('Unexpected fixture length')
  const rows = lines.map((line, i) => {
    const values = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
      .map(value => value.replace(/^"(.*)"$/, '$1').replaceAll('""', '"'))
    const [name, price, description, imageUrl, category] = values
    const marker = run + '-' + (i + 1)
    if (values.length !== data.header.length || (name && !name.includes(marker)) ||
        !description.includes(marker) || !imageUrl.includes(marker)) throw Error('Unsafe fixture marker')
    return { marker, values, name, price, description, imageUrl, category_id: Number(category) }
  })
  const products = item.expected.products.map(p => ({
    ...p, name: render(p.name), description: render(p.description), imageUrl: render(p.imageUrl),
  }))
  const file = { name: basename(item.fixture), mimeType: item.fixture.endsWith('.csv') ? 'text/csv' : 'text/plain',
    buffer: Buffer.from(csv) }
  return { run, file, rows, products, headers: header ? header.split(',') : [] }
}

export type Batch = ReturnType<typeof prepare>

export async function catalog(): Promise<Product[]> {
  const response = await fetch(api + '/products', { redirect: 'error', signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw Error('Catalog HTTP ' + response.status)
  const items: Product[] = await response.json()
  if (!Array.isArray(items) || items.some(p => !Number.isSafeInteger(p.id) || p.id <= 0) ||
      new Set(items.map(p => p.id)).size !== items.length) throw Error('Unsafe catalog snapshot')
  return items.sort((a, b) => a.id - b.id)
}

export function delta(before: Product[], after: Product[]) {
  const ids = new Set(before.map(p => p.id))
  return { original: after.filter(p => ids.has(p.id)), added: after.filter(p => !ids.has(p.id)) }
}

// Fail closed on concurrent writes, altered old rows or ambiguous ownership.
export function owned(before: Product[], after: Product[], batch: Batch) {
  const { original, added } = delta(before, after)
  if (!isDeepStrictEqual(original, before)) throw Error('Original catalog changed')
  const seen = new Set<string>()
  for (const p of added) {
    const matches = batch.rows.filter(r => p.name === r.name && (
      (p.description === r.description && p.imageUrl === r.imageUrl) ||
      (r.name !== '' && r.description.includes(',') &&
        p.description === '"' + r.description.slice(0, r.description.indexOf(',')) &&
        p.description.includes(r.marker))
    ))
    if (matches.length !== 1 || seen.has(matches[0].marker))
      throw Error('Unverified or ambiguous new product ID ' + p.id)
    seen.add(matches[0].marker)
  }
  return added
}
