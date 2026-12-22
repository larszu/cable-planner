// Registry der ERP-Adapter. Eine Stelle, an der ein Anbieter dazukommt.
import type { ErpAdapter, ErpVendor } from './erpAdapter.js'
import { currentRmsAdapter } from './currentRmsApiClient.js'
import { easyjobAdapter } from './easyjobApiClient.js'
import { flexAdapter } from './flexApiClient.js'
import { hirehopAdapter } from './hirehopApiClient.js'

export const ERP_ADAPTER: Readonly<Record<ErpVendor, ErpAdapter>> = {
  easyjob: easyjobAdapter,
  hirehop: hirehopAdapter,
  currentrms: currentRmsAdapter,
  flex: flexAdapter,
}

export const erpAdapter = (vendor: string): ErpAdapter => {
  if (!Object.hasOwn(ERP_ADAPTER, vendor)) throw new Error(`Unbekannte Mietsoftware: "${vendor}".`)
  return ERP_ADAPTER[vendor as ErpVendor]
}
