// Read only the target app. Never print Apple responses, tokens or exception details.
const { sign } = require('node:crypto')
const { readFileSync } = require('node:fs')
const bundle = 'com.jumpingjaxllc.operations'
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')

async function check(key, request = fetch) {
  const now = Math.floor(Date.now() / 1000)
  const header = encode({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' })
  const payload = encode({ iss: process.env.ASC_ISSUER_ID, iat: now - 5,
    exp: now + 120, aud: 'appstoreconnect-v1', scope: ['GET /v1/apps?filter[bundleId]=' + bundle + '&fields[apps]=bundleId'] })
  const input = header + '.' + payload
  const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' })
  const url = new URL('https://api.appstoreconnect.apple.com/v1/apps')
  url.searchParams.set('filter[bundleId]', bundle)
  url.searchParams.set('fields[apps]', 'bundleId')
  url.searchParams.set('limit', '1')
  const result = await request(url, {
    headers: { Authorization: 'Bearer ' + input + '.' + signature.toString('base64url') },
    signal: AbortSignal.timeout(20000), redirect: 'error'
  })
  const skew = Date.parse(result.headers.get('date')) - Date.now()
  if (Math.abs(skew) > 60000) return 'Runner and Apple clocks differ by more than one minute.'
  if (result.status === 401) return 'Apple rejected API authentication (401).'
  if (result.status === 403) return 'Apple denied access to list apps (403).'
  if (result.status !== 200) return 'Apple app lookup returned HTTP ' + result.status + '.'
  const { data } = await result.json()
  if (!Array.isArray(data)) return 'Unexpected Apple response.'
  if (data[0]?.attributes?.bundleId !== bundle) return 'Apple accepted authentication but the app record was not visible.'
  return null
}

module.exports = check
if (require.main === module) {
  (async () => {
    const problem = await check(readFileSync(process.argv[2]))
    if (problem) {
      console.error('::error::' + problem)
      process.exitCode = 1
    } else console.log('Apple confirmed access to the Jumping Jax app record.')
  })().catch(() => {
    console.error('::error::Could not complete the Apple request. Check runner connectivity and runtime.')
    process.exitCode = 1
  })
}
