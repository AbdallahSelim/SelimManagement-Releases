import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const FCM_SERVICE_ACCOUNT = Deno.env.get('FCM_SERVICE_ACCOUNT')!

interface SendPushPayload {
  title: string
  body: string
  data?: Record<string, string>
  userId?: string
}

Deno.serve(async (req) => {
  try {
    const { title, body, data, userId }: SendPushPayload = await req.json()
    if (!title || !body) return new Response('Missing title or body', { status: 400 })

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    let query = supabase.from('push_tokens').select('token')
    if (userId) query = query.eq('user_id', userId)

    const { data: tokens, error } = await query
    if (error || !tokens?.length) {
      return new Response('No tokens found', { status: 200 })
    }

    const accessToken = await getFcmAccessToken()

    const results = await Promise.allSettled(
      tokens.map(t => sendFcmMessage(accessToken, t.token, title, body, data))
    )

    return new Response(JSON.stringify({ sent: results.length }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (err: any) {
    return new Response(err.message, { status: 500 })
  }
})

async function getFcmAccessToken(): Promise<string> {
  const sa = JSON.parse(FCM_SERVICE_ACCOUNT)
  const now = Math.floor(Date.now() / 1000)

  const b64 = (obj: any) => btoa(JSON.stringify(obj))
  const header = b64({ alg: 'RS256', typ: 'JWT' })
  const payload = b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: sa.token_uri,
    exp: now + 3600,
    iat: now,
  })

  const encoder = new TextEncoder()
  const keyData = pemToBinary(sa.private_key)
  const key = await crypto.subtle.importKey(
    'pkcs8',
    keyData,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    encoder.encode(`${header}.${payload}`),
  )

  const jwt = `${header}.${payload}.${b64(new Uint8Array(signature))}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  const tokenData = await res.json()
  return tokenData.access_token
}

async function sendFcmMessage(
  accessToken: string,
  token: string,
  title: string,
  body: string,
  data?: Record<string, string>,
) {
  const message = {
    message: {
      token,
      notification: { title, body },
      data: data || {},
      android: { priority: 'high' },
    },
  }

  const res = await fetch(
    'https://fcm.googleapis.com/v1/projects/selimmanagementapp/messages:send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    },
  )
  return res.json()
}

function pemToBinary(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  return bytes.buffer
}
