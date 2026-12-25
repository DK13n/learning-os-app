export type ToolErrorCode =
  | 'http'
  | 'invalid_key'
  | 'model_not_found'
  | 'network'
  | 'not_found'
  | 'overloaded'
  | 'quota'

export class ToolError extends Error {
  override name = 'ToolError'
  constructor(
    readonly code: ToolErrorCode,
    /** What the service itself said, if anything. */
    readonly detail = '',
  ) {
    super(detail || code)
  }
}

/** `fetch` that reports a failed connection as a ToolError; aborts pass through. */
export async function toolFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new ToolError('network')
  }
}
