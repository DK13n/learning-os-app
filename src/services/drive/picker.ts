import { getGoogleApiKey, getGoogleClientId } from './config'
import { DriveError } from './errors'
import { getAccessToken } from './googleAuth'

let loading: Promise<void> | undefined

function loadPicker(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      loading = undefined
      script.remove()
      reject(new DriveError('network', 'Could not load Google Picker'))
    }
    script.src = 'https://apis.google.com/js/api.js'
    script.async = true
    script.onload = () => gapi.load('picker', { callback: () => resolve(), onerror: fail })
    script.onerror = fail
    document.head.append(script)
  })
  return loading
}

/**
 * Shows Google's own window with just this file. Choosing it lets the app read and write the file
 * with this account from now on. Returns false if the learner closed the window.
 */
export async function pickFile(fileId: string): Promise<boolean> {
  await loadPicker()
  const { picker } = google
  return new Promise((resolve) => {
    new picker.PickerBuilder()
      .addView(new picker.DocsView().setFileIds(fileId))
      .setOAuthToken(getAccessToken())
      .setDeveloperKey(getGoogleApiKey())
      // The Cloud project number, without which the choice grants nothing.
      .setAppId(getGoogleClientId().split('-')[0]!)
      .setLocale('vi')
      .setCallback(({ action, docs }) => {
        if (action === picker.Action.PICKED) resolve(docs?.[0]?.id === fileId)
        else if (action === picker.Action.CANCEL || action === picker.Action.ERROR) resolve(false)
      })
      .build()
      .setVisible(true)
  })
}
