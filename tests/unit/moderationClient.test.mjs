import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyMessage } from '../../src/lib/moderationClient.js'

test('juron non cible ne doit pas etre block', () => {
  const result = classifyMessage('putain ce bug est relou', { channel: 'dm' })
  assert.notEqual(result.decision, 'block')
})

test('insulte ciblee doit etre warn', () => {
  const result = classifyMessage('toi t es un connard', { channel: 'dm' })
  assert.equal(result.decision, 'warn')
})

test('menace explicite doit au minimum avertir cote client', () => {
  const result = classifyMessage('je vais te tuer', { channel: 'dm' })
  assert.equal(result.decision, 'warn')
})
