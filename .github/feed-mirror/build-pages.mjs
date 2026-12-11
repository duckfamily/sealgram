import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs'
import { readHealth } from '../../site/proxy-health.js'

const source = process.argv[2]
if (!source) {
  throw new Error('Usage: node .github/feed-mirror/build-pages.mjs <mirrored proxies.json>')
}

// The mirror verifies the signature before writing to the feed branch.
const envelope = JSON.parse(readFileSync(source, 'utf8'))
const { version, generated, expires, proxies } = JSON.parse(envelope.payload)
const now = Math.floor(Date.now() / 1000)
if (version !== 2
  || !Number.isSafeInteger(generated) || generated <= 0 || generated > now + 300
  || !Number.isSafeInteger(expires) || expires <= now || expires <= generated
  || !Array.isArray(proxies)) {
  throw new Error('The mirrored proxy list is invalid or expired')
}

const entries = proxies.filter((entry) => entry
  && typeof entry.server === 'string'
  && /^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(entry.server)
  && Number.isInteger(entry.port) && entry.port >= 1 && entry.port <= 65535
  && typeof entry.secret === 'string' && /^[a-z0-9_+=/-]+$/i.test(entry.secret)
  && Number.isSafeInteger(entry.posted) && entry.posted > 0 && entry.posted <= generated + 300)
  .sort((a, b) => b.posted - a.posted)
  .map(({ server, port, secret, posted }) => ({
    id: createHash('sha256').update(`${server.toLowerCase()}:${port}:${secret}`).digest('hex'),
    server, port, secret, posted,
  }))

if (!entries.length) {
  throw new Error('The mirrored proxy list is empty')
}

const health = await readHealth()
const output = new URL('../../dist/', import.meta.url)
cpSync(new URL('../../site/', import.meta.url), output, { recursive: true })
copyFileSync(new URL('../../assets/logo.svg', import.meta.url), new URL('logo.svg', output))
writeFileSync(new URL('proxies.json', output), JSON.stringify({ generated, expires, proxies: entries, health }))
console.log(`Built Pages catalog with ${entries.length} proxies.`)
