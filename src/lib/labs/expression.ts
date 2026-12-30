import { compileFunction } from '../grading/math'

/** Heavy (mathjs): import dynamically. */

type Scope = Record<string, number>
export interface Expression {
  /** NaN where there is no real value. */
  evaluate(scope: Scope): number
  error?: string
}

/** Tries `scope` first, because mathjs reports unknown names only when it evaluates. */
export function readExpression(expr: string, scope: Scope): Expression {
  try {
    const evaluate = compileFunction(expr)
    evaluate(scope)
    return {
      evaluate: (values) => {
        try {
          return evaluate(values)
        } catch {
          return NaN
        }
      },
    }
  } catch (error) {
    return { evaluate: () => NaN, error: String(error) }
  }
}
