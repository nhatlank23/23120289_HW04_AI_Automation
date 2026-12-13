import { test as base, expect } from '@playwright/test'
import { appendFileSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { api, catalog, delta, owned, prepare, type Batch, type Product, type ImportCase } from '../helpers/importCsv'
import { loginAdmin } from '../helpers/auth'
import { categories } from '../data/fr-16.json'

type Session = { batch: Batch; before: Product[]; read: () => Promise<Product[]> }
const directory = 'evidence/fr16-local'
const lock = directory + '/pending.json'

async function stableCatalog() {
  let last = await catalog()
  await expect.poll(async () => {
    const next = await catalog()
    const same = isDeepStrictEqual(last, next)
    last = next
    return same
  }, { timeout: 6000 }).toBe(true)
  return last
}

export const test = base.extend<{ item: ImportCase | undefined; session: Session }>({
  item: [undefined, { option: true }],
  session: async ({ page, browserName, item }, use, info) => {
    if (!item) throw Error('Missing FR-16 case')
    if (existsSync(lock)) {
      const reason = 'BLOCKED: unresolved catalog cleanup or active import. Inspect ' + lock
      info.annotations.push({ type: 'BLOCKED', description: reason })
      info.skip(true, reason)
      return
    }
    const batch = prepare(item, browserName)
    const url = info.project.metadata.adminURL
    if (new URL(url).origin !== 'http://localhost:5174') throw Error('Expected local HW04 Admin')
    await loginAdmin(page, url)
    const token = await page.evaluate(() => localStorage.getItem('adminToken'))
    if (!token) throw Error('Missing admin session')
    const headers = { Authorization: 'Bearer ' + token }
    const me = await fetch(api + '/users/me', { headers, redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (!me.ok || (await me.json()).role !== 'admin') throw Error('Admin access required')
    const list = await page.request.get(api + '/categories')
    expect(list.ok()).toBe(true)
    const available = await list.json()
    for (const [id, name] of Object.entries(categories)) {
      expect(available).toContainEqual(expect.objectContaining({ id: Number(id), name }))
    }
    const before = await catalog()
    if (JSON.stringify(before).includes(batch.run)) throw Error('Run marker already exists')
    mkdirSync(directory, { recursive: true })
    const log = (event: string, ids: number[]) => appendFileSync(directory + '/' + batch.run + '.jsonl',
      JSON.stringify({ event, ids, run: batch.run, markers: batch.rows.map(r => r.marker) }) + '\n')
    // A prior cleanup failure also blocks replacement workers.
    writeFileSync(lock, JSON.stringify({ run: batch.run }), { flag: 'wx' })
    let pending = 0
    page.on('request', r => {
      if (r.method() === 'POST' && r.url() === api + '/admin/import-products') pending++
    })
    page.on('requestfinished', r => {
      if (r.method() === 'POST' && r.url() === api + '/admin/import-products') pending--
    })
    const read = async () => {
      const after = await stableCatalog()
      log('observed', delta(before, after).added.map(p => p.id))
      return after
    }
    try {
      log('before', before.map(p => p.id))
      await use({ batch, before, read })
    } finally {
      // Teardown runs in the fixture's own teardown phase even on assertion failure.
      // A failed network request might already have reached the server.
      // Never assume an unchanged snapshot means a pending import has finished.
      if (pending) {
        await read()
        await expect.poll(() => pending, {
          timeout: 5000, message: 'Import completion uncertain. Inspect ' + lock,
        }).toBe(0)
      }
      const after = await read()
      const additions = owned(before, after, batch)
      for (const candidate of additions) {
        const fresh = owned(before, await catalog(), batch).find(p => p.id === candidate.id)
        if (!isDeepStrictEqual(candidate, fresh)) throw Error('Product changed before cleanup')
        const res = await fetch(api + '/products/' + candidate.id, {
          method: 'DELETE', headers, redirect: 'error', signal: AbortSignal.timeout(5000),
        })
        if (!res.ok) throw Error('Cleanup failed for ID ' + candidate.id)
        log('delete', [candidate.id])
      }
      expect(await stableCatalog(), 'Full catalog after cleanup').toEqual(before)
      log('restored', before.map(p => p.id))
      unlinkSync(lock)
    }
  },
})
