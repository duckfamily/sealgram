import { healthNetworks, rankProxies, readHealth, validHealth } from './proxy-health.js'

const pageSize = 5
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
const catalogHeader = document.querySelector('#catalog-header')
const updated = document.querySelector('#updated')
const status = document.querySelector('#status')
const list = document.querySelector('#proxies')
const template = document.querySelector('#proxy-template')
const more = document.querySelector('#more')
const retry = document.querySelector('#retry')
const networkPicker = document.querySelector('#network-picker')
const network = document.querySelector('#network')

let feed
let health
let rows = []
let shown = 0
let expiryTimer

function showDate(element, seconds) {
  const date = new Date(seconds * 1000)
  element.dateTime = date.toISOString()
  element.textContent = dateFormat.format(date)
}

function showUnavailable(message) {
  clearTimeout(expiryTimer)
  feed = undefined
  list.replaceChildren()
  list.hidden = true
  catalogHeader.hidden = true
  networkPicker.hidden = true
  more.hidden = true
  status.hidden = false
  status.textContent = message
  retry.hidden = false
}

function checkExpiry() {
  if (!feed) return

  const timeLeft = feed.expires * 1000 - Date.now()
  if (timeLeft <= 0) {
    showUnavailable('Срок действия списка истёк. Попробуйте обновить его позже.')
    return
  }

  if (health && !validHealth(health)) setHealth(undefined)
  clearTimeout(expiryTimer)
  const healthTimeLeft = health ? health.expires * 1000 - Date.now() : Infinity
  expiryTimer = setTimeout(checkExpiry, Math.min(timeLeft, Math.max(100, healthTimeLeft), 60_000))
}

function makeRow({ server, port, secret, posted, success, failed }) {
  const row = template.content.firstElementChild.cloneNode(true)
  const params = new URLSearchParams({ server, port, secret })
  const connect = row.querySelector('.connect')
  const copy = row.querySelector('.copy')
  const copyField = row.querySelector('.copy-field')

  row.querySelector('.address').textContent = `${server}:${port}`
  showDate(row.querySelector('time'), posted)
  const checks = row.querySelector('.checks')
  checks.textContent = success === undefined
    ? 'Проверок пока нет'
    : `Сработал в ${success} из ${success + failed} проверок`
  connect.href = `tg://proxy?${params}`
  connect.addEventListener('click', (event) => {
    checkExpiry()
    if (!feed) event.preventDefault()
  })

  copy.addEventListener('click', async () => {
    checkExpiry()
    if (!feed) return

    const shareUrl = `https://t.me/proxy?${params}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      copy.textContent = 'Ссылка скопирована'
    } catch {
      copyField.value = shareUrl
      copyField.hidden = false
      copyField.focus()
      copyField.select()
    }
  })

  return row
}

function showMore(moveFocus = false) {
  checkExpiry()
  if (!feed) return

  const next = rows.slice(shown, shown + pageSize).map(makeRow)
  list.append(...next)
  shown += next.length
  more.hidden = shown >= rows.length
  if (moveFocus) next[0]?.querySelector('.connect').focus()
}

function renderCatalog(limit = pageSize) {
  rows = rankProxies(feed.proxies, health, network.value)
  shown = Math.min(rows.length, limit)
  list.replaceChildren(...rows.slice(0, shown).map(makeRow))
  list.hidden = !rows.length
  more.hidden = shown >= rows.length
  status.hidden = Boolean(rows.length)
  status.textContent = rows.length ? '' : 'По последним проверкам в этой сети рабочие прокси пока не найдены.'
}

function setHealth(value, limit = Math.max(shown, pageSize)) {
  health = value
  const selected = network.value
  const options = healthNetworks(health, feed.proxies)
  network.replaceChildren(new Option('Все сети', ''), ...options.map(([key, label]) => new Option(label, key)))
  if (options.some(([key]) => key === selected)) network.value = selected
  networkPicker.hidden = options.length === 0
  renderCatalog(limit)
}

async function loadFeed() {
  retry.disabled = true
  status.hidden = false
  status.textContent = 'Загружаем список…'

  try {
    const response = await fetch('./proxies.json', { cache: 'no-cache' })
    if (!response.ok) throw new Error('Snapshot unavailable')

    const snapshot = await response.json()
    if (!Number.isSafeInteger(snapshot.generated)
      || !Number.isSafeInteger(snapshot.expires)
      || !Array.isArray(snapshot.proxies) || !snapshot.proxies.length) {
      throw new Error('Invalid snapshot')
    }

    feed = snapshot
    health = validHealth(snapshot.health) ? snapshot.health : undefined
    checkExpiry()
    if (!feed) return

    setHealth(health, pageSize)
    showDate(updated, feed.generated)
    catalogHeader.hidden = false
    retry.hidden = true
    readHealth().then((live) => {
      if (live && feed === snapshot) {
        setHealth(live)
        checkExpiry()
      }
    })
  } catch {
    showUnavailable('Список прокси временно недоступен. Попробуйте обновить его.')
  } finally {
    retry.disabled = false
  }
}

more.addEventListener('click', () => showMore(true))
retry.addEventListener('click', loadFeed)
network.addEventListener('change', () => renderCatalog())
document.addEventListener('visibilitychange', checkExpiry)
loadFeed()
