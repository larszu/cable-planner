/**
 * Resource budget for automatic expansion of externally provided port groups.
 * Real 576x576 and 1152-port routers fit comfortably. Never silently clamp a
 * large or invalid count: callers show the error before creating any ports.
 * This is not a hardware limit and does not change existing catalogue records.
 */
export const PORT_EXPANSION_BUDGET = 8192

export const portCount = (value: unknown): number => {
  const count = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || count > PORT_EXPANSION_BUDGET) {
    throw new Error(`Invalid port count: use a finite whole number from 1 to ${PORT_EXPANSION_BUDGET}.`)
  }
  return count
}

export const validatePortExpansion = (counts: Iterable<number>): void => {
  let total = 0
  for (const count of counts) {
    total += portCount(count)
    if (total > PORT_EXPANSION_BUDGET) throw new Error(`Too many ports to expand safely (${total}); maximum is ${PORT_EXPANSION_BUDGET} per automatic expansion. Split the operation.`)
  }
}
