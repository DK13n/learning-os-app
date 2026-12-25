import { expect, it } from 'vitest'
import type { NotificationConfig } from '../schemas'
import { addRecipient, normalizeConfig, recipients, removeRecipient } from './notifications'

const old: NotificationConfig = {
  enabled: true,
  channel: 'gmail',
  recipient_email: 'self',
  style: 'short_study_alert',
  extra: 1,
}
const learners = [
  { email: 'on@x.vn', name: 'On', notify: true },
  { email: 'off@x.vn', notify: false },
]
const active = (config: NotificationConfig) =>
  recipients(config, learners).filter((r) => r.status === 'on').map((r) => r.email)

it('fills in an old config and keeps unknown fields', () => {
  expect(normalizeConfig({ ...old, recipient_emails: [' A@x.vn', 'a@x.vn', 'bad'] })).toEqual({
    ...old,
    recipient_emails: ['a@x.vn'],
    auto_sync_drive_permissions: true,
    auto_collect_learner_emails: true,
    excluded_emails: [],
    app_url: '',
  })
})
it('respects opt-outs, exclusions and the collection setting', () => {
  expect(active({ ...old, recipient_email: 'Boss@x.vn', recipient_emails: ['off@x.vn'] })).toEqual(['boss@x.vn', 'on@x.vn'])
  expect(active({ ...old, excluded_emails: ['on@x.vn'] })).toEqual([])
  expect(active({ ...old, auto_collect_learner_emails: false })).toEqual([])
})
it('excludes people the agents would find again and simply drops the others', () => {
  const config = addRecipient(old, 'Typed@x.vn')
  expect(active(config)).toEqual(['typed@x.vn', 'on@x.vn'])
  expect(removeRecipient(config, 'typed@x.vn', learners)).toMatchObject({ recipient_emails: [], excluded_emails: [] })
  const without = removeRecipient(config, 'on@x.vn', learners)
  expect(without.excluded_emails).toEqual(['on@x.vn'])
  expect(active(addRecipient(without, 'on@x.vn'))).toContain('on@x.vn')
})
