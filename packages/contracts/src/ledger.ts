import { z } from 'zod'
import { CompanyIdSchema, IdSchema } from './ids.ts'
import { MoneyVndSchema } from './money.ts'
import { RoundSchema } from './commands.ts'

export const AccountSchema = z.enum([
  'cash', 'inventory', 'receivable', 'payable', 'equity', 'revenue', 'cogs',
  'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance',
  // Beta accounts are optional in balances; missing or zero leaves legacy replay bytes unchanged.
  'interest', 'loan', 'fixed_asset', 'channel_fees', 'tech_asset', 'tech_fees', 'insurance',
])
export type Account = z.infer<typeof AccountSchema>
export const LedgerLineSchema = z.strictObject({
  account: AccountSchema, debit: MoneyVndSchema, credit: MoneyVndSchema,
}).refine(line => (line.debit > 0) !== (line.credit > 0), { message: 'Exactly one side must be positive' })

const EntrySchema = z.strictObject({
  txId: IdSchema, companyId: CompanyIdSchema, week: RoundSchema, day: z.number().int().min(1).max(7),
  lines: z.array(LedgerLineSchema).min(2), cause: z.string().min(1).max(240),
})
export type LedgerEntry = z.infer<typeof EntrySchema>

export function isBalanced(entry: LedgerEntry): boolean {
  if (entry.lines.length < 2) return false
  let debit = 0n
  let credit = 0n
  for (const line of entry.lines) {
    if (!Number.isSafeInteger(line.debit) || !Number.isSafeInteger(line.credit)
      || line.debit < 0 || line.credit < 0 || (line.debit > 0) === (line.credit > 0)) return false
    debit += BigInt(line.debit)
    credit += BigInt(line.credit)
  }
  return debit === credit
}

export const LedgerEntrySchema = EntrySchema.refine(isBalanced, { message: 'Unbalanced ledger entry', path: ['lines'] })
