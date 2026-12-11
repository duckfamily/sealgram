const healthUrl = 'https://sealgram-updates.vercel.app/api/proxy-health'
// Keep the full MCC/MNC, including leading zeroes, when looking up a name.
const carriers = new Map([
  ['25001', 'МТС'],
  ['25002', 'МегаФон'],
  ['25008', 'Вайнах Телеком'],
  ['25009', 'Skylink'],
  ['25011', 'Yota'],
  ['25016', 'Миател'],
  ['25018', '12.ru'],
  ['25019', 'Альфа-Мобайл'],
  ['25020', 't2'],
  ['25022', 'Вайнах Телеком'],
  ['25026', 'ВТБ Мобайл'],
  ['25027', 'Летай'],
  ['25032', 'Win mobile'],
  ['25034', 'Крымтелеком'],
  ['25035', 'Мотив'],
  ['25037', 'MCN Mobile'],
  ['25039', 'Ростелеком'],
  ['25040', 'ВТК Мобайл'],
  ['25045', 'Газпромбанк Мобайл'],
  ['25050', 'СберМобайл'],
  ['25054', 'Миранда-медиа'],
  ['25057', 'Matrix Mobile'],
  ['25060', 'Волна мобайл'],
  ['25062', 'Т-Мобайл'],
  ['25099', 'Билайн'],
])

export function validHealth(value) {
  return Number.isSafeInteger(value?.expires) && value.expires * 1000 > Date.now()
    && Array.isArray(value.reports) && value.reports.every((report) => report
      && typeof report.id === 'string' && typeof report.city === 'string'
      && typeof report.carrier === 'string'
      && Number.isSafeInteger(report.success) && report.success >= 0
      && Number.isSafeInteger(report.failed) && report.failed >= 0)
}

export async function readHealth() {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(2500) })
    if (!response.ok) return undefined
    const health = await response.json()
    return validHealth(health) ? health : undefined
  } catch {
    return undefined
  }
}

function networkKey({ city, carrier }) {
  return JSON.stringify([city, carrier])
}

export function healthNetworks(health, proxies) {
  const ids = new Set(proxies.map((proxy) => proxy.id))
  const networks = new Map()
  for (const report of health?.reports ?? []) {
    if (!ids.has(report.id) || !report.city && !report.carrier) continue
    const carrier = carrierName(report.carrier)
    const label = [report.city, carrier].filter(Boolean).join(' · ')
    networks.set(networkKey(report), label)
  }
  return [...networks].sort((a, b) => a[1].localeCompare(b[1], 'ru'))
}

function carrierName(code) {
  if (!code) return 'Wi-Fi / проводная сеть'
  if (code === 'mobile') return 'Мобильная сеть'
  return carriers.get(code) ?? `Мобильная сеть (${code.slice(0, 3)}-${code.slice(3)})`
}

export function rankProxies(proxies, health, network) {
  const byProxy = new Map()
  for (const report of health?.reports ?? []) {
    if (network && networkKey(report) !== network) continue
    const counts = byProxy.get(report.id) ?? { success: 0, failed: 0 }
    counts.success += report.success
    counts.failed += report.failed
    byProxy.set(report.id, counts)
  }

  return proxies.map((proxy) => ({ ...proxy, ...byProxy.get(proxy.id) }))
    .filter(({ success, failed }) => !network || success !== 0 || failed < 3)
    .sort((a, b) => score(b) - score(a) || (b.success ?? 0) - (a.success ?? 0) || b.posted - a.posted)
}

function score({ success = 0, failed = 0 }) {
  const total = success + failed
  if (!total) return 0
  return success === 0 ? -1 : success / total
}
