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

/** Shows Google's own window and returns the chosen IDs, or none if it was closed. */
async function openPicker(
  title: string,
  viewOf: (picker: typeof google.picker) => google.picker.DocsView,
): Promise<string[]> {
  await loadPicker()
  const { picker } = google
  return new Promise((resolve) => {
    const builder = new picker.PickerBuilder()
      .setTitle(title)
      .setOAuthToken(getAccessToken())
      .setDeveloperKey(getGoogleApiKey())
      // The Cloud project number, without which the choice grants nothing.
      .setAppId(getGoogleClientId().split('-')[0]!)
      .setLocale('vi')
      .setCallback(({ action, docs }) => {
        if (action === picker.Action.PICKED) resolve((docs ?? []).map((doc) => doc.id))
        else if (action === picker.Action.CANCEL || action === picker.Action.ERROR) resolve([])
      })
    builder.addView(viewOf(picker)).build().setVisible(true)
  })
}

/** Lets somebody choose the folder of a class. */
export async function pickClassFolder(): Promise<string | undefined> {
  const [id] = await openPicker('Chọn thư mục lớp', (picker) => {
    const view = new picker.DocsView(picker.ViewId.FOLDERS)
    view.setIncludeFolders(true).setSelectFolderEnabled(true)
    view.setMode(picker.DocsViewMode.LIST)
    view.setMimeTypes('application/vnd.google-apps.folder')
    return view
  })
  return id
}

/** Shows only what is in the folder: Google lets the app open a file once somebody chose it. */
export async function pickCoursePlan(folderId: string): Promise<string | undefined> {
  const [id] = await openPicker('Chọn course_plan.json trong thư mục lớp', (picker) => {
    const view = new picker.DocsView()
    view.setParent(folderId)
    view.setMode(picker.DocsViewMode.LIST)
    return view
  })
  return id
}
