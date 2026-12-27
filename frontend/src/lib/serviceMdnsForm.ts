import { fieldOps } from './configOps'
import { mdnsRepeaterPath } from './serviceMdnsParse'
import type { MdnsRepeaterConfig } from './serviceMdnsTypes'
import type { ConfigOp } from './vyosApi'

export interface MdnsRepeaterFormValues {
  interfaces: string[]
  ipVersion: string
  cacheEntries: string
  vrrpDisable: boolean
  browseDomains: string[]
  allowServices: string[]
}

export function mdnsConfigToFormValues(config: MdnsRepeaterConfig): MdnsRepeaterFormValues {
  return {
    interfaces: config.interfaces,
    ipVersion: config.ipVersion ?? '',
    cacheEntries: config.cacheEntries ?? '',
    vrrpDisable: config.vrrpDisable,
    browseDomains: config.browseDomains,
    allowServices: config.allowServices,
  }
}

export function mdnsRepeaterFormToOps(before: MdnsRepeaterFormValues, after: MdnsRepeaterFormValues): ConfigOp[] {
  return fieldOps(mdnsRepeaterPath(), before, after, {
    interfaces: ['interface'],
    ipVersion: ['ip-version'],
    cacheEntries: ['cache-entries'],
    vrrpDisable: ['vrrp-disable'],
    browseDomains: ['browse-domain'],
    allowServices: ['allow-service'],
  })
}
