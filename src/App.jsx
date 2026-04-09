import { useMemo, useState } from 'react'
import './App.css'

const gatewayBaseUrl = import.meta.env.VITE_GATEWAY_URL || 'http://localhost:8080'

function decodeJwtPayload(token) {
  if (!token) {
    return null
  }

  try {
    const base64Url = token.split('.')[1]
    if (!base64Url) {
      return null
    }

    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
    const normalized = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = atob(normalized)
    return JSON.parse(payload)
  } catch {
    return null
  }
}

function App() {
  const [email, setEmail] = useState('admin@scalecore.local')
  const [password, setPassword] = useState('admin')
  const [registerName, setRegisterName] = useState('New User')
  const [registerEmail, setRegisterEmail] = useState('new.user@scalecore.local')
  const [registerPassword, setRegisterPassword] = useState('newuser123')
  const [token, setToken] = useState(sessionStorage.getItem('qa-token') || '')
  const [method, setMethod] = useState('GET')
  const [route, setRoute] = useState('/gateway/products')
  const [body, setBody] = useState('')
  const [status, setStatus] = useState('Idle')
  const [responseText, setResponseText] = useState('No request yet')
  const [latencyMs, setLatencyMs] = useState(0)
  const [checksRunning, setChecksRunning] = useState(false)
  const [healthChecks, setHealthChecks] = useState([
    { label: 'Gateway alive', status: 'idle', details: 'Not executed yet' },
    { label: 'Auth flow', status: 'idle', details: 'Not executed yet' },
    { label: 'Products route', status: 'idle', details: 'Not executed yet' },
    { label: 'Users protected route', status: 'idle', details: 'Not executed yet' },
    { label: 'Orders protected route', status: 'idle', details: 'Not executed yet' }
  ])

  const jwtPayload = useMemo(() => decodeJwtPayload(token), [token])

  const quickRequests = [
    {
      label: 'Products public read',
      method: 'GET',
      route: '/gateway/products',
      body: ''
    },
    {
      label: 'User list (auth required)',
      method: 'GET',
      route: '/gateway/users',
      body: ''
    },
    {
      label: 'Create order',
      method: 'POST',
      route: '/gateway/orders',
      body: JSON.stringify(
        {
          items: [
            {
              productId: '00000000-0000-0000-0000-000000000001',
              productName: 'Keyboard',
              quantity: 1,
              unitPrice: 59.9
            }
          ]
        },
        null,
        2
      )
    }
  ]

  async function requestApi(selectedMethod, selectedRoute, selectedBody) {
    const fullUrl = `${gatewayBaseUrl}${selectedRoute}`

    try {
      const started = performance.now()
      setStatus(`Loading ${selectedMethod} ${selectedRoute}...`)

      const headers = {
        'Content-Type': 'application/json'
      }

      if (token) {
        headers.Authorization = `Bearer ${token}`
      }

      const options = {
        method: selectedMethod,
        headers
      }

      if (selectedMethod !== 'GET' && selectedBody?.trim()) {
        options.body = selectedBody
      }

      const response = await fetch(fullUrl, options)
      const text = await response.text()

      setLatencyMs(Math.round(performance.now() - started))
      setStatus(`HTTP ${response.status}`)

      try {
        const pretty = JSON.stringify(JSON.parse(text), null, 2)
        setResponseText(pretty)
      } catch {
        setResponseText(text || '(empty response)')
      }
    } catch (error) {
      setStatus('Network error')
      setResponseText(error.message)
    }
  }

  async function runAllChecks() {
    setChecksRunning(true)
    setStatus('Running smoke checks...')

    const checks = [
      {
        label: 'Gateway alive',
        method: 'GET',
        route: '/gateway/products',
        body: '',
        acceptedStatuses: [200, 401]
      },
      {
        label: 'Auth flow',
        method: 'POST',
        route: '/gateway/auth/token',
        body: JSON.stringify({ email, password }),
        acceptedStatuses: [200, 400, 401]
      },
      {
        label: 'Products route',
        method: 'GET',
        route: '/gateway/products',
        body: '',
        acceptedStatuses: [200, 401]
      },
      {
        label: 'Users protected route',
        method: 'GET',
        route: '/gateway/users',
        body: '',
        acceptedStatuses: [200, 401, 403]
      },
      {
        label: 'Orders protected route',
        method: 'GET',
        route: '/gateway/orders',
        body: '',
        acceptedStatuses: [200, 401, 403]
      }
    ]

    const nextState = []

    for (const check of checks) {
      try {
        const started = performance.now()
        const headers = { 'Content-Type': 'application/json' }

        if (token) {
          headers.Authorization = `Bearer ${token}`
        }

        const options = {
          method: check.method,
          headers
        }

        if (check.method !== 'GET' && check.body) {
          options.body = check.body
        }

        const response = await fetch(`${gatewayBaseUrl}${check.route}`, options)
        const elapsed = Math.round(performance.now() - started)
        const ok = check.acceptedStatuses.includes(response.status)

        nextState.push({
          label: check.label,
          status: ok ? 'ok' : 'fail',
          details: `HTTP ${response.status} in ${elapsed} ms`
        })
      } catch (error) {
        nextState.push({
          label: check.label,
          status: 'fail',
          details: error.message
        })
      }
    }

    setHealthChecks(nextState)
    const failed = nextState.filter((item) => item.status === 'fail').length
    setStatus(failed === 0 ? 'Smoke checks passed' : `Smoke checks: ${failed} failed`)
    setChecksRunning(false)
  }

  async function handleLogin(event) {
    event.preventDefault()

    const loginBody = JSON.stringify({ email, password })
    const fullUrl = `${gatewayBaseUrl}/gateway/auth/token`

    try {
      setStatus('Login in progress...')
      const started = performance.now()

      const response = await fetch(fullUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: loginBody
      })

      const text = await response.text()
      setLatencyMs(Math.round(performance.now() - started))

      if (!response.ok) {
        setStatus(`Login failed (${response.status})`)
        setResponseText(text || 'No details')
        return
      }

      let parsedToken = ''
      try {
        const parsed = JSON.parse(text)
        parsedToken = parsed.token || parsed.access_token || ''
      } catch {
        parsedToken = text.replaceAll('"', '').trim()
      }

      if (!parsedToken) {
        setStatus('Login response has no token')
        setResponseText(text)
        return
      }

      setToken(parsedToken)
      sessionStorage.setItem('qa-token', parsedToken)
      setStatus('Login success')
      setResponseText(text)
    } catch (error) {
      setStatus('Login network error')
      setResponseText(error.message)
    }
  }

  async function handleRegister(event) {
    event.preventDefault()

    const registerBody = JSON.stringify({
      name: registerName,
      email: registerEmail,
      password: registerPassword
    })

    const fullUrl = `${gatewayBaseUrl}/gateway/auth/register`

    try {
      setStatus('Register in progress...')
      const started = performance.now()

      const response = await fetch(fullUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: registerBody
      })

      const text = await response.text()
      setLatencyMs(Math.round(performance.now() - started))

      if (!response.ok) {
        setStatus(`Register failed (${response.status})`)
        setResponseText(text || 'No details')
        return
      }

      setStatus('Register success')
      setResponseText(text || 'User created')
      setEmail(registerEmail)
      setPassword(registerPassword)
    } catch (error) {
      setStatus('Register network error')
      setResponseText(error.message)
    }
  }

  function logout() {
    sessionStorage.removeItem('qa-token')
    setToken('')
    setStatus('Logged out')
  }

  return (
    <main className="qa-shell">
      <header className="hero-banner">
        <p className="eyebrow">ScaleCore Quality Console</p>
        <h1>Microservice Test Bench</h1>
        <p className="subtitle">
          Quick gateway-driven checks for auth, protected routes, and custom payloads.
        </p>
        <div className="chip-row">
          <span className="chip">Gateway: {gatewayBaseUrl}</span>
          <span className="chip">Latency: {latencyMs} ms</span>
          <span className="chip chip-status">Status: {status}</span>
        </div>
      </header>

      <section className="grid-panels">
        <article className="panel">
          <h2>1. Auth</h2>
          <form className="stack" onSubmit={handleLogin}>
            <label>
              Email
              <input value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <div className="row">
              <button type="submit">Login</button>
              <button type="button" className="ghost" onClick={logout}>
                Logout
              </button>
            </div>
          </form>

          <form className="stack" onSubmit={handleRegister}>
            <label>
              Register name
              <input
                value={registerName}
                onChange={(event) => setRegisterName(event.target.value)}
              />
            </label>
            <label>
              Register email
              <input
                value={registerEmail}
                onChange={(event) => setRegisterEmail(event.target.value)}
              />
            </label>
            <label>
              Register password
              <input
                type="password"
                value={registerPassword}
                onChange={(event) => setRegisterPassword(event.target.value)}
              />
            </label>
            <button type="submit" className="ghost">
              Register user
            </button>
          </form>

          <p className="muted">Token preview:</p>
          <pre>{token ? `${token.slice(0, 18)}...${token.slice(-18)}` : 'No token stored'}</pre>
          <p className="muted">JWT payload:</p>
          <pre>{jwtPayload ? JSON.stringify(jwtPayload, null, 2) : 'Unreadable or missing token'}</pre>
        </article>

        <article className="panel">
          <h2>2. Quick Actions</h2>
          <div className="stack">
            {quickRequests.map((req) => (
              <button
                key={req.label}
                type="button"
                className="action"
                onClick={() => {
                  setMethod(req.method)
                  setRoute(req.route)
                  setBody(req.body)
                  requestApi(req.method, req.route, req.body)
                }}
              >
                {req.label}
              </button>
            ))}
            <button type="button" className="action secondary" onClick={runAllChecks} disabled={checksRunning}>
              {checksRunning ? 'Running checks...' : 'Run all checks'}
            </button>
          </div>
        </article>

        <article className="panel">
          <h2>3. Health & Smoke</h2>
          <div className="stack">
            {healthChecks.map((check) => (
              <div key={check.label} className="health-item">
                <div className="health-left">
                  <span className={`dot dot-${check.status}`} />
                  <strong>{check.label}</strong>
                </div>
                <span className="health-details">{check.details}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="panel panel-wide">
          <h2>4. Custom Request</h2>
          <div className="stack">
            <div className="row">
              <label className="inline-label">
                Method
                <select value={method} onChange={(event) => setMethod(event.target.value)}>
                  <option>GET</option>
                  <option>POST</option>
                  <option>PUT</option>
                  <option>DELETE</option>
                </select>
              </label>
              <label className="inline-label fill">
                Route
                <input value={route} onChange={(event) => setRoute(event.target.value)} />
              </label>
            </div>
            <label>
              JSON body
              <textarea
                rows={10}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder={`{\n  "key": "value"\n}`}
              />
            </label>
            <button type="button" onClick={() => requestApi(method, route, body)}>
              Send request
            </button>
          </div>
        </article>

        <article className="panel panel-wide">
          <h2>5. Response Console</h2>
          <pre className="response">{responseText}</pre>
        </article>
      </section>
    </main>
  )
}

export default App
