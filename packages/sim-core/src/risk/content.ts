import { RiskContentSchema } from '@tc/contracts'
import { cachedSchema } from '../immutable-validation.ts'

export const RiskContentInputSchema = cachedSchema(RiskContentSchema)
