import { getAccessToken } from '../drive/googleAuth'
import { API, RestDriveAdapter, UPLOAD_API } from '../drive/restAdapter'

const DOC = 'application/vnd.google-apps.document'
export const FOLDER = 'application/vnd.google-apps.folder'
const FIELDS = 'id,name,mimeType,modifiedTime,trashed,appProperties,parents,shared'

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  modifiedTime: string
  trashed?: boolean
  appProperties?: Record<string, string>
  /** Absent if the app may open the file but not its folder. */
  parents?: string[]
  shared?: boolean
}

/** Marks, seen by this app alone, that tell its files apart. */
export interface Marks {
  /** Classes of the online store carry no `losKind`. */
  losKind: 'private'
  losClass: string
  losSlot: string
  /** On the class folder: the course plan it was made from. */
  losPlan?: string
}
const has = (key: keyof Marks, value: string) =>
  `appProperties has { key='${key}' and value='${value}' }`

/** Creates files, which the app may then open with this account on every device. */
export class ClassDrive extends RestDriveAdapter {
  constructor() {
    super(getAccessToken)
  }

  /** Every file of a class, those in the bin as well. */
  listClass = (classId: string) => this.list(has('losClass', classId))

  /** The folders of all private classes made with this account. */
  listFolders = () =>
    this.list(`${has('losKind', 'private')} and ${has('losSlot', 'folder:')} and trashed = false`)

  /** What the app can see in a folder: files it made, and files somebody chose for it. */
  listFolder = (folderId: string) => this.list(`'${folderId}' in parents and trashed = false`)

  private async list(q: string): Promise<DriveFile[]> {
    const files: DriveFile[] = []
    let pageToken = ''
    do {
      const response = await this.request(API, {
        q,
        fields: `nextPageToken,files(${FIELDS})`,
        pageSize: '1000',
        ...(pageToken && { pageToken }),
      })
      const page = (await response.json()) as { files: DriveFile[]; nextPageToken?: string }
      files.push(...page.files)
      pageToken = page.nextPageToken ?? ''
    } while (pageToken)
    return files
  }

  async get(fileId: string): Promise<DriveFile> {
    return (await this.request(`${API}/${fileId}`, { fields: FIELDS })).json()
  }

  /** Makes a folder somebody chose the folder of a class. */
  async markFolder(folderId: string, marks: Marks): Promise<void> {
    await this.request(
      `${API}/${folderId}`,
      { fields: 'id' },
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appProperties: marks }),
      },
    )
  }

  async readText({ id, mimeType }: DriveFile): Promise<string> {
    return (await this.read(id, mimeType !== DOC)).text
  }

  async createFolder(name: string, marks: Marks, parent?: string): Promise<DriveFile> {
    const response = await this.request(
      API,
      { fields: FIELDS },
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: FOLDER,
          parents: parent && [parent],
          appProperties: marks,
        }),
      },
    )
    return response.json()
  }

  /** Creates a Google Doc with its text in one request, so it is never empty. */
  async createDoc(name: string, text: string, parent: string, marks: Marks): Promise<DriveFile> {
    const boundary = `los-${crypto.randomUUID()}`
    const metadata = { name, mimeType: DOC, parents: [parent], appProperties: marks }
    const part = (type: string, content: string) =>
      `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${content}\r\n`
    const response = await this.request(
      UPLOAD_API,
      { uploadType: 'multipart', fields: FIELDS },
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: `${part('application/json', JSON.stringify(metadata))}${part('text/plain', text)}--${boundary}--`,
      },
    )
    return response.json()
  }

  /** Replaces the whole text and returns the new `modifiedTime`. */
  async replaceText(fileId: string, data: object): Promise<string> {
    const response = await this.request(
      `${UPLOAD_API}/${fileId}`,
      { uploadType: 'media', fields: 'modifiedTime' },
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'text/plain; charset=UTF-8' },
        body: JSON.stringify(data, null, 2),
      },
    )
    return ((await response.json()) as { modifiedTime: string }).modifiedTime
  }
}
