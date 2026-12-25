import { normalizeEmail, type NotificationConfig, type RegisteredLearner } from '../schemas'

const uniqueEmails = (list: (string | undefined)[]) => [
  ...new Set(list.flatMap((email) => normalizeEmail(email) ?? [])),
]

/** The config with every field present and every email valid, as the app writes it. */
export function normalizeConfig(config: NotificationConfig) {
  const main = normalizeEmail(config.recipient_email)
  return {
    ...config,
    recipient_email: main ?? 'self',
    recipient_emails: uniqueEmails([main, ...(config.recipient_emails ?? [])]),
    auto_sync_drive_permissions: config.auto_sync_drive_permissions ?? true,
    auto_collect_learner_emails: config.auto_collect_learner_emails ?? true,
    excluded_emails: uniqueEmails(config.excluded_emails ?? []),
    app_url: config.app_url ?? '',
  }
}

export interface Recipient {
  email: string
  name?: string
  /** `off`: the learner opted out. `excluded`: removed by the class owner. */
  status: 'on' | 'off' | 'excluded'
}

/** Everyone the study alerts concern. */
export function recipients(config: NotificationConfig, learners: RegisteredLearner[]): Recipient[] {
  const { recipient_emails, excluded_emails, auto_collect_learner_emails } = normalizeConfig(config)
  const known = new Map(learners.map((l) => [normalizeEmail(l.email), l]))
  const collected = auto_collect_learner_emails ? learners.map((l) => l.email) : []
  return uniqueEmails([...recipient_emails, ...collected, ...excluded_emails]).map((email) => {
    const learner = known.get(email)
    const status = excluded_emails.includes(email)
      ? 'excluded'
      : learner?.notify === false
        ? 'off'
        : 'on'
    return { email, name: learner?.name, status }
  })
}

export function addRecipient(config: NotificationConfig, email: string): NotificationConfig {
  const full = normalizeConfig(config)
  return {
    ...full,
    recipient_emails: uniqueEmails([...full.recipient_emails, email]),
    excluded_emails: full.excluded_emails.filter((e) => e !== normalizeEmail(email)),
  }
}

/**
 * Stops alerts to an address. Someone the agents would find again, a registered learner or the
 * main recipient, has to be excluded; an address typed in by hand is simply dropped.
 */
export function removeRecipient(
  config: NotificationConfig,
  email: string,
  learners: RegisteredLearner[],
): NotificationConfig {
  const full = normalizeConfig(config)
  const returns =
    full.recipient_email === email || learners.some((l) => normalizeEmail(l.email) === email)
  return {
    ...full,
    recipient_emails: full.recipient_emails.filter(
      (e) => e !== email || e === full.recipient_email,
    ),
    excluded_emails: returns
      ? uniqueEmails([...full.excluded_emails, email])
      : full.excluded_emails.filter((e) => e !== email),
  }
}
