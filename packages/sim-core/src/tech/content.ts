import { TechContentSchema } from '@tc/contracts'
import { cachedSchema } from '../immutable-validation.ts'

export const TechContentInputSchema = cachedSchema(TechContentSchema)
