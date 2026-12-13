import { randomUUID } from 'node:crypto'
import { test as base, expect } from '@playwright/test'
import { credentials } from '../helpers/auth'
import { baseline } from '../data/fr-04.json'

type Identity = { id: number; email: string; role: string }
type Account = Identity & { password: string }

// Node fetch keeps fixture credentials out of Playwright request traces.
async function api(path: string, method: string, token?: string, body?: object) {
  const response = await fetch('http://localhost:3000/api/' + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw Error(method + ' ' + path + ' returned ' + response.status)
  return response.json()
}

async function removeTemporaryUser(token: string, email: string, id?: number) {
  const users: Identity[] = await api('admin/users', 'GET', token)
  const matches = users.filter(user => user.email === email)
  if (matches.length === 0 && id === undefined) return
  const [user] = matches
  if (matches.length !== 1 || !Number.isSafeInteger(user.id) ||
      (id !== undefined && user.id !== id) || user.role !== 'user') {
    throw Error('Cleanup stopped: temporary account identity mismatch for ' + email)
  }
  await api('admin/users/' + user.id, 'DELETE', token)
  const remaining: Identity[] = await api('admin/users', 'GET', token)
  expect(remaining.some(row => row.id === user.id || row.email === email),
    'Temporary profile still present: ' + email).toBe(false)
}

export const test = base.extend<{ account: Account }>({
  account: async ({}, use) => {
    const admin = await api('login', 'POST', undefined, credentials('ADMIN'))
    if (!admin.token || admin.user.role !== 'admin') throw Error('Admin required for cleanup')
    const email = 'hw04-' + randomUUID() + '@example.test'
    const password = randomUUID() + 'Aa1!'
    let id: number | undefined
    try {
      const registration = await api('register', 'POST', undefined, {
        email, password, name: baseline.name,
      })
      id = registration.id
      if (typeof id !== 'number' || !Number.isSafeInteger(id)) throw Error('Missing account ID')
      const { token, user } = await api('login', 'POST', undefined, { email, password })
      if (!token || user.id !== id || user.email !== email || user.role !== 'user')
        throw Error('Unexpected fixture identity')
      await api('users/me', 'PUT', token, baseline)
      const { name, phone, shipping_address, ...rest } = await api('users/me', 'GET', token)
      expect({ name, phone, shipping_address, id: rest.id, email: rest.email, role: rest.role })
        .toEqual({ ...baseline, id, email, role: user.role })
      await use({ id, email, password, role: user.role })
    } finally {
      await removeTemporaryUser(admin.token, email, id)
    }
  },
})
