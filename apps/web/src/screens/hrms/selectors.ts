import type { Command, Content, WorkforceGroup } from '@tc/contracts'

type Role = WorkforceGroup['role']
type Roles = Content['roles']
type ProjectedGroup = Pick<WorkforceGroup, 'role' | 'headcount' | 'weeklyWageVnd'>

function checked(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('HRMS projection overflow')
  return value
}

/** The cap for replacing a role's existing layoff, or appending a new one. */
export function layoffCap(workforce: readonly WorkforceGroup[], commands: readonly Command[], role: Role): number {
  let count = workforce.filter(group => group.role === role).reduce((sum, group) => checked(sum + group.headcount), 0)
  for (const command of commands) {
    if (command.type === 'LAYOFF' && command.role === role) break
    if (command.type === 'HIRE' && command.role === role && count + command.count <= 10_000) count += command.count
  }
  return count
}

/** Estimate the eventual workforce; new hires start the following week. */
export function projectWorkforce(workforce: readonly WorkforceGroup[], roles: Roles, commands: readonly Command[]): ProjectedGroup[] {
  const groups = workforce.map(({ role, headcount, weeklyWageVnd }) => ({ role, headcount, weeklyWageVnd }))
  for (const command of commands) {
    if (command.type !== 'HIRE' && command.type !== 'LAYOFF') continue
    const role = roles.find(item => item.role === command.role)
    if (!role) continue
    const count = groups.filter(group => group.role === command.role).reduce((sum, group) => checked(sum + group.headcount), 0)
    const next = count + (command.type === 'HIRE' ? command.count : -command.count)
    if (next < 0 || next > 10_000) continue
    if (command.type === 'HIRE') {
      groups.push({ role: command.role, headcount: command.count, weeklyWageVnd: role.baseWeeklyWageVnd })
    } else {
      let remaining = command.count
      for (const group of groups) {
        if (group.role !== command.role) continue
        const removed = Math.min(group.headcount, remaining)
        group.headcount -= removed
        remaining -= removed
      }
    }
  }
  return groups
}

export function projectedHeadcount(groups: readonly ProjectedGroup[], role: Role): number {
  return groups.filter(group => group.role === role).reduce((sum, group) => checked(sum + group.headcount), 0)
}

export function projectedWageBill(groups: readonly ProjectedGroup[], role?: Role): number {
  return groups.filter(group => role === undefined || group.role === role)
    .reduce((sum, group) => checked(sum + checked(group.headcount * group.weeklyWageVnd)), 0)
}

export function capacityPerDay(groups: readonly ProjectedGroup[], roles: Roles, role: Role): number {
  const content = roles.find(item => item.role === role)
  return content ? checked(projectedHeadcount(groups, role) * content.dailyCapacity) : 0
}
