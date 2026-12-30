// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ClassroomView } from '../lib/useClassroom'
import { CloudError } from '../services/cloud/api'
import { SyncStatus } from './SyncStatus'

vi.mock('../lib/sync', () => ({
  needsSession: () => false,
  useAuthState: () => 'signed_out',
  useSyncActivity: () => ({ syncing: false, error: new CloudError('network', 'Không kết nối được.') }),
}))
vi.mock('../services/drive/progressSync', () => ({ hasSession: () => true, syncsProgress: () => true }))

const show = (unsent: number, lastSyncedAt: string | null) =>
  render(
    <SyncStatus
      view={{ unsent, classroom: { id: 'c', mode: 'cloud', problems: [], lastSyncedAt } } as unknown as ClassroomView}
    />,
  )
afterEach(cleanup)

it('says offline that results are safe on the device', () => {
  show(2, '2026-12-30T00:00:00.000Z')
  expect(screen.getByText(/2 kết quả đã lưu trên máy, sẽ tự gửi khi có mạng/)).toBeTruthy()
})

it('promises nothing for a class that was never downloaded', () => {
  show(0, null)
  expect(screen.getByText('Không kết nối được.')).toBeTruthy()
})
