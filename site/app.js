const pageSize = 5
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
const catalogHeader = document.querySelector('#catalog-header')
const updated = document.querySelector('#updated')
const status = document.querySelector('#status')
const list = document.querySelector('#proxies')
const template = document.querySelector('#proxy-template')
const more = document.querySelector('#more')
const retry = document.querySelector('#retry')

let feed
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

  clearTimeout(expiryTimer)
  expiryTimer = setTimeout(checkExpiry, Math.min(timeLeft, 60_000))
}

function makeRow({ server, port, secret, posted }) {
  const row = template.content.firstElementChild.cloneNode(true)
  const params = new URLSearchParams({ server, port, secret })
  const connect = row.querySelector('.connect')
  const copy = row.querySelector('.copy')
  const copyField = row.querySelector('.copy-field')

  row.querySelector('.address').textContent = `${server}:${port}`
  showDate(row.querySelector('time'), posted)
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

  const rows = feed.proxies.slice(shown, shown + pageSize).map(makeRow)
  list.append(...rows)
  shown += rows.length
  more.hidden = shown >= feed.proxies.length
  if (moveFocus) rows[0]?.querySelector('.connect').focus()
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
    shown = 0
    showMore()
    if (!feed) return

    showDate(updated, feed.generated)
    catalogHeader.hidden = false
    list.hidden = false
    status.hidden = true
    retry.hidden = true
  } catch {
    showUnavailable('Список прокси временно недоступен. Попробуйте обновить его.')
  } finally {
    retry.disabled = false
  }
}

more.addEventListener('click', () => showMore(true))
retry.addEventListener('click', loadFeed)
document.addEventListener('visibilitychange', checkExpiry)
loadFeed()
