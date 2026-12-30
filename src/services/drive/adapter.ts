import type { LearnerProgress, ProjectManifest } from '../../schemas'
import type { Classroom } from '../cache/db'
import { cloudAdapter } from '../cloud/adapter'
import { getGoogleApiKey } from './config'
import { getAccessToken } from './googleAuth'
import { RestDriveAdapter } from './restAdapter'

export interface DriveText {
  text: string
  /** True for a plain .json file, false for a Google Doc. */
  raw: boolean
}

export interface DriveFileInfo {
  canEdit: boolean
  ownedByMe: boolean
  /** Changes with every write; compared to notice other people's writes. */
  modifiedTime: string
  /** Absent when the app may open the file but not its folder. */
  parents?: string[]
}

export interface DriveAdapter {
  /** ID of 00_Registry_Index.json directly inside the folder. */
  findRegistry(folderId: string): Promise<string>
  /** `raw` is what an earlier read reported; it saves a request. */
  read(fileId: string, raw?: boolean): Promise<DriveText>
  info(fileId: string): Promise<DriveFileInfo>
  /** Callers must first read the file, merge into what they read, and pass the result. */
  writeProgress(fileId: string, progress: LearnerProgress): Promise<void>
  /** Same rule; only `notification_config` and `updated_at` may differ from what was read. */
  writeManifest(fileId: string, manifest: ProjectManifest): Promise<void>
}

/** Acts as the signed-in learner. All writing goes through this, whatever the classroom's mode. */
export const accountAdapter = (): DriveAdapter =>
  new RestDriveAdapter(() => ({ token: getAccessToken() }))

/** Reads a classroom's content. */
export async function adapterFor(
  classroom: Pick<Classroom, 'mode' | 'cloud'>,
): Promise<DriveAdapter> {
  switch (classroom.mode) {
    case 'cloud':
      return cloudAdapter(classroom)
    case 'google':
      return accountAdapter()
    case 'public':
      return new RestDriveAdapter(() => ({ apiKey: getGoogleApiKey() }))
    case 'demo':
      return (await import('./demoAdapter')).demoDriveAdapter
  }
}
