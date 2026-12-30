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

type View = google.picker.DocsView

/** Shows Google's own window and returns the chosen IDs, or none if it was closed. */
async function openPicker(
  title: string,
  views: (picker: typeof google.picker) => View[],
  multiple = false,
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
    for (const view of views(picker)) builder.addView(view)
    if (multiple) builder.enableFeature(picker.Feature.MULTISELECT_ENABLED)
    builder.build().setVisible(true)
  })
}

/**
 * Shows just these files. Choosing one lets the app read and write it with this account from now
 * on. Returns the IDs that were chosen.
 */
export const pickFiles = (fileIds: string[]): Promise<string[]> =>
  openPicker(
    fileIds.length > 1 ? 'Chọn tất cả các file bên dưới' : 'Chọn file bên dưới',
    (picker) => [
      new picker.DocsView().setFileIds(fileIds.join(',')).setMode(picker.DocsViewMode.LIST),
    ],
    fileIds.length > 1,
  )

export const pickFile = async (fileId: string): Promise<boolean> =>
  (await pickFiles([fileId])).includes(fileId)

/** Lets somebody choose the file a private class is made from. */
export async function pickCoursePlan(): Promise<string | undefined> {
  const [id] = await openPicker('Chọn file course_plan.json', (picker) => {
    const view = new picker.DocsView()
    view.setMode(picker.DocsViewMode.LIST)
    view.setQuery('course_plan')
    return [view]
  })
  return id
}

/** Lets the learner choose the registry of a private folder, whose files the app cannot list. */
export async function pickRegistry(folderId: string, filename: string): Promise<string | undefined> {
  const [id] = await openPicker(`Chọn file ${filename}`, (picker) => {
    const inFolder = new picker.DocsView()
    inFolder.setIncludeFolders(true).setMode(picker.DocsViewMode.LIST)
    inFolder.setParent(folderId)
    const byName = new picker.DocsView()
    byName.setMode(picker.DocsViewMode.LIST)
    byName.setQuery(filename.replace('.json', ''))
    return [inFolder, byName]
  })
  return id
}
