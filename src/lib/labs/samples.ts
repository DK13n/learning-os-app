/** Errors this close to epsilon, relative to it, cannot be told apart from it in floating point. */
const EDGE = 1e-9

export const isEdge = (error: number, epsilon: number) => Math.abs(error - epsilon) <= epsilon * EDGE

/** The number near x with the fewest decimals that is accepted, so that it can be checked by hand. */
export function simplest(x: number, accepts: (x: number) => boolean): number {
  for (let digits = 0; digits <= 6; digits++) {
    const scale = 10 ** digits
    for (const near of [Math.floor(x * scale) / scale, Math.ceil(x * scale) / scale]) {
      if (accepts(near)) return near
    }
  }
  return x
}
