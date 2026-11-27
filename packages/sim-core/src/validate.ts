import { CommandSchema, type ValidateCommands } from '@tc/contracts'

export const validateCommands: ValidateCommands = (state, companyId, commands, content) => {
  const accepted: ReturnType<ValidateCommands>['accepted'] = []
  const rejected: ReturnType<ValidateCommands>['rejected'] = []
  const company = state.companies.find(item => item.id === companyId)
  let cash = BigInt(company?.cash ?? 0)
  const workforce = new Map<string, number>()
  for (const group of company?.workforce ?? []) workforce.set(group.role, (workforce.get(group.role) ?? 0) + group.headcount)

  for (const command of commands) {
    let reason = ''
    if (!CommandSchema.safeParse(command).success) reason = 'Lệnh không hợp lệ'
    else if (state.phase !== 'PREPARE') reason = 'Không trong giai đoạn chuẩn bị'
    else if (!company) reason = 'Không tìm thấy công ty'
    else {
      if ('skuId' in command) {
        const sku = content.skus.find(item => item.id === command.skuId)
        if (!sku || sku.categoryId !== company.categoryId) reason = 'SKU không thuộc ngành công ty'
      }
      if (!reason && command.type === 'SET_GT_DELIVERY_LIMIT') {
        const cluster = content.clusters.find(item => item.id === command.clusterId)
        if (!cluster || cluster.regionId !== company.regionId || !content.outlets.some(outlet => outlet.clusterId === cluster.id && company.partnerOutletIds.includes(outlet.id))) {
          reason = 'Cụm không có điểm đối tác'
        }
      }
      if (!reason && command.type === 'EXPAND_OUTLETS') {
        const region = content.regions.find(item => item.id === command.regionId)
        if (!region || !region.open || region.id !== company.regionId) reason = 'Địa bàn không hợp lệ'
        else reason = 'Chưa có chi phí mở điểm bán'
      }
      if (!reason && command.type === 'PLACE_PO') {
        const offer = content.suppliers.find(item => item.id === command.supplierId)?.offers.find(item => item.skuId === command.skuId)
        if (!offer) reason = 'Nhà cung cấp không bán SKU này'
        else if (command.qty < offer.moq) reason = 'Chưa đạt số lượng tối thiểu'
        else {
          const cost = BigInt(command.qty) * BigInt(offer.unitCostVnd)
          if (cost > BigInt(Number.MAX_SAFE_INTEGER) || cost > cash) reason = 'Không đủ tiền hoặc giá trị quá lớn'
          else cash -= cost
        }
      }
      if (!reason && (command.type === 'HIRE' || command.type === 'LAYOFF' || command.type === 'SET_WAGE')) {
        if (!content.roles.some(item => item.role === command.role)) reason = 'Vai trò không hợp lệ'
        else if (command.type !== 'SET_WAGE') {
          const count = (workforce.get(command.role) ?? 0) + (command.type === 'HIRE' ? command.count : -command.count)
          if (count < 0 || count > 10_000) reason = 'Số nhân viên không hợp lệ'
          else workforce.set(command.role, count)
        }
      }
    }
    if (reason) rejected.push({ command, reason })
    else accepted.push({ companyId, command })
  }
  return { accepted, rejected }
}
