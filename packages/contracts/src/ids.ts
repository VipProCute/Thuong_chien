import { z } from 'zod'

export const IdSchema = z.string().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
export const MatchIdSchema = IdSchema
export const CompanyIdSchema = IdSchema
export const RegionIdSchema = IdSchema
export const CategoryIdSchema = IdSchema
export const SkuIdSchema = IdSchema
export const OutletIdSchema = IdSchema
export const ClusterIdSchema = IdSchema
export const SupplierIdSchema = IdSchema
export const LotIdSchema = IdSchema
export const RoleSchema = z.enum(['sales', 'warehouse', 'admin'])

export type MatchId = string
export type CompanyId = string
export type RegionId = string
export type CategoryId = string
export type SkuId = string
export type OutletId = string
export type ClusterId = string
export type SupplierId = string
export type LotId = string
export type Role = string
