import { parseUrl } from '../../lib/parseUrl'
import { DriveError } from './errors'

/** Accepts a Google Drive folder URL or a bare folder ID. */
export function parseFolderId(input: string): string {
  const text = input.trim()
  if (/^[\w-]{19,}$/.test(text)) return text
  const address = text.startsWith('drive.google.com/') ? `https://${text}` : text
  const url = parseUrl(address)
  if (url?.hostname === 'drive.google.com') {
    const id =
      url.pathname.match(/\/folders\/([\w-]+)/)?.[1] ??
      (url.pathname === '/open' ? url.searchParams.get('id')?.match(/^[\w-]+$/)?.[0] : undefined)
    if (id) return id
  }
  throw new DriveError('invalid_folder_link', 'Not a Google Drive folder link or ID')
}
