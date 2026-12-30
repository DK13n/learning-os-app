/**
 * Whether a folder somebody chose can become a new class. The app writes only to files it made
 * itself, but a second class among the files of another would confuse people and Gemini.
 */

export interface FolderItem {
  name: string
  /** Marks this app gave the file: `losClass`, `losSlot` and, for private classes, `losKind`. */
  appProperties?: Record<string, string>
}

export type FolderState =
  | { kind: 'free' }
  /** The folder of a class this app made. */
  | { kind: 'class'; classId: string; isPrivate: boolean }
  /** A folder within one, such as `02_Lessons`. */
  | { kind: 'inside' }
  /** It holds class files without being marked as a class. */
  | { kind: 'occupied' }

export const ROOT_SLOT = 'folder:'
const CLASS_FILE = /^(00_(Write_Map|Project_Manifest|Registry_Index)(\.json)?|0[1-4]_(Weekly_Plans|Lessons|Visual_Exercises|Logs))$/

/** `items` are the files in the folder that this app can see. */
export function stateOfFolder(folder: FolderItem, items: FolderItem[]): FolderState {
  const { losClass, losSlot, losKind } = folder.appProperties ?? {}
  if (losClass) {
    return losSlot === ROOT_SLOT
      ? { kind: 'class', classId: losClass, isPrivate: losKind === 'private' }
      : { kind: 'inside' }
  }
  const isOccupied = items.some(({ name, appProperties }) =>
    // The whole folder of another class may lie in it.
    appProperties?.losClass ? appProperties.losSlot !== ROOT_SLOT : CLASS_FILE.test(name),
  )
  return { kind: isOccupied ? 'occupied' : 'free' }
}

export const isPlanName = (name: string) => /^course_plan(\.json)?$/i.test(name.trim())
