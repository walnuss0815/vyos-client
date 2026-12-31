import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import type { CommitResponse } from '../lib/vyosApi'
import { server } from '../test/mocks/server'
import { useCommitMessagesStore } from './commitMessages'
import { useSessionStore } from './session'
import { withCommitMessage } from './withCommitMessage'

const session = () => useSessionStore.getState()
const messages = () => useCommitMessagesStore.getState().messages
const expire = () => session().handleUnauthorized(session().generation)

async function login(user: string) {
  server.use(http.post('/api/auth/login', () => HttpResponse.json({ user })))
  await session().login(user, 'pw')
}

/** Starts a change, and returns what lets its answer arrive. */
function change() {
  let resolve: (response: CommitResponse) => void
  const promise = new Promise<CommitResponse>((r) => (resolve = r))
  const shown = withCommitMessage(promise)
  return () => {
    resolve({ pendingConfirm: false, message: 'WARNING' })
    return shown
  }
}

beforeEach(() => {
  sessionStorage.clear()
  useCommitMessagesStore.setState({ messages: [] })
  useSessionStore.setState({ user: null, lastUser: null, status: 'unknown', sessionExpired: false, generation: 0 })
})

it.each([
  ['signed out', () => session().logout()],
  ['lost the session', expire],
])('drops a message for a user who has %s if someone else is signed in', async (_, leave) => {
  await login('alice')
  const answer = change()
  await leave()
  await login('bob')
  await answer()
  expect(messages()).toEqual([])
})

it('drops a message that arrives after the user has signed out', async () => {
  await login('alice')
  const answer = change()
  await session().logout()
  await answer()
  expect(messages()).toEqual([])
})

it('shows a message to the same user after an expired session', async () => {
  await login('alice')
  const answer = change()
  expire()
  await login('alice')
  await answer()
  expect(messages()).toEqual(['WARNING'])
})

it('shows a message that arrives between two sessions only to the same user', async () => {
  await login('alice')
  const answer = change()
  expire()
  await answer()
  await login('alice')
  expect(messages()).toEqual(['WARNING'])
  expire()
  await login('bob')
  expect(messages()).toEqual([])
})
