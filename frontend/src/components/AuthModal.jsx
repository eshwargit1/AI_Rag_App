import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import appIcon from '../assets/app-icon.png'
import { useWorkspace } from '../context/useWorkspace'
import Icon from './Icon'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function evaluatePassword(password) {
  const hasLength = password.length >= 8
  const hasCase = /[A-Z]/.test(password) && /[a-z]/.test(password)
  const hasNumber = /\d/.test(password)
  const hasSymbol = /[^A-Za-z0-9]/.test(password)

  const score =
    Number(hasLength) + Number(hasCase) + Number(hasNumber) + Number(hasSymbol)

  let level = 'weak'
  let label = 'Weak'
  if (score === 4) {
    level = 'strong'
    label = 'Strong'
  } else if (score === 3 && hasLength) {
    level = 'medium'
    label = 'Medium'
  }

  return {
    score,
    level,
    label,
    checks: [
      { id: 'len', label: '8+ chars', ok: hasLength },
      { id: 'case', label: 'Aa case', ok: hasCase },
      { id: 'num', label: 'Number', ok: hasNumber },
      { id: 'sym', label: 'Symbol', ok: hasSymbol },
    ],
  }
}

export default function AuthModal() {
  const {
    authModalMode,
    closeAuthModal,
    registerAccount,
    loginAccount,
  } = useWorkspace()
  const navigate = useNavigate()

  const [isFlipped, setIsFlipped] = useState(authModalMode === 'login')

  // Register state
  const [regName, setRegName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [showRegPass, setShowRegPass] = useState(false)
  const [regError, setRegError] = useState('')
  const [regBusy, setRegBusy] = useState(false)

  // Login state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPass, setShowLoginPass] = useState(false)
  const [loginNotice, setLoginNotice] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)

  useEffect(() => {
    if (!authModalMode) return
    function onKey(e) {
      if (e.key === 'Escape') closeAuthModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [authModalMode, closeAuthModal])

  if (!authModalMode) return null

  const strength = evaluatePassword(regPassword)
  const activeBarColor =
    strength.level === 'strong'
      ? 'bg-emerald-500'
      : strength.level === 'medium'
        ? 'bg-amber-500'
        : 'bg-rose-500'

  async function handleRegisterSubmit(e) {
    e.preventDefault()
    setRegError('')

    const cleanName = regName.trim()
    const cleanEmail = regEmail.trim()

    if (cleanName.length < 2) {
      setRegError('Enter your full name (at least 2 characters).')
      return
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setRegError('Enter a valid email address.')
      return
    }
    if (strength.level === 'weak') {
      setRegError(
        'Password is weak. Include 8+ characters, uppercase & lowercase letters, a number, and a symbol.',
      )
      return
    }

    setRegBusy(true)
    try {
      await registerAccount({
        name: cleanName,
        email: cleanEmail,
        password: regPassword,
      })
      setLoginEmail(cleanEmail)
      setLoginPassword('')
      setLoginError('')
      setLoginNotice('Account created! Sign in to open your dashboard.')
      setRegPassword('')
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
      setIsFlipped(true)
    } catch (err) {
      setRegError(
        err instanceof Error ? err.message : 'Unable to create account.',
      )
    } finally {
      setRegBusy(false)
    }
  }

  async function handleLoginSubmit(e) {
    e.preventDefault()
    setLoginError('')

    const cleanEmail = loginEmail.trim()
    if (!EMAIL_RE.test(cleanEmail)) {
      setLoginError('Enter a valid email address.')
      return
    }
    if (!loginPassword) {
      setLoginError('Enter your password.')
      return
    }

    setLoginBusy(true)
    try {
      await loginAccount({
        email: cleanEmail,
        password: loginPassword,
      })
      navigate('/dashboard')
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Invalid email or password.',
      )
    } finally {
      setLoginBusy(false)
    }
  }

  function flipToLogin(e) {
    e?.currentTarget?.blur()
    setRegError('')
    setLoginError('')
    setIsFlipped(true)
  }

  function flipToRegister(e) {
    e?.currentTarget?.blur()
    setLoginNotice('')
    setLoginError('')
    setIsFlipped(false)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFlipped ? 'Sign in to PDFture.chat AI' : 'Create your PDFture.chat AI account'}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs [color-scheme:light]"
    >
      <div className="auth-perspective w-full max-w-[420px]">
        <div className={`auth-flip-card ${isFlipped ? 'is-flipped' : ''}`}>
          {/* FRONT FACE: REGISTER */}
          <div
            inert={isFlipped ? true : undefined}
            className={`auth-flip-face rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl ${
              isFlipped ? 'pointer-events-none' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src={appIcon}
                  alt=""
                  className="size-9 shrink-0 rounded-xl object-cover shadow-2xs"
                />
                <div>
                  <h2 className="m-0 text-base font-bold text-[#11131c]">
                    Create your account
                  </h2>
                  <p className="m-0 text-xs text-slate-500">
                    Register to access PDFture.chat AI workspace
                  </p>
                </div>
              </div>
              <button
                type="button"
                tabIndex={isFlipped ? -1 : 0}
                onClick={closeAuthModal}
                aria-label="Close popup"
                className="grid size-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3.5">
              <div>
                <label
                  htmlFor="reg-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Full name
                </label>
                <div className="relative">
                  <Icon
                    name="user"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="reg-name"
                    type="text"
                    tabIndex={isFlipped ? -1 : 0}
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Alex Morgan"
                    autoComplete="name"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm text-[#11131c] focus:border-[#4338ca] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Email address
                </label>
                <div className="relative">
                  <Icon
                    name="mail"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="reg-email"
                    type="email"
                    tabIndex={isFlipped ? -1 : 0}
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm text-[#11131c] focus:border-[#4338ca] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Icon
                    name="lock"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="reg-password"
                    type={showRegPass ? 'text' : 'password'}
                    tabIndex={isFlipped ? -1 : 0}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create a strong password"
                    autoComplete="new-password"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-10 text-sm text-[#11131c] focus:border-[#4338ca] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    tabIndex={isFlipped ? -1 : 0}
                    onClick={() => setShowRegPass((v) => !v)}
                    aria-label={showRegPass ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-slate-600"
                  >
                    <Icon name={showRegPass ? 'eyeOff' : 'eye'} size={15} />
                  </button>
                </div>

                {/* Live Password Strength Indicator */}
                {regPassword.length > 0 && (
                  <div className="mt-2 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="grid flex-1 grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((idx) => (
                          <span
                            key={idx}
                            className={`h-1.5 rounded-full transition-colors duration-200 ${
                              idx <= strength.score
                                ? activeBarColor
                                : 'bg-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          strength.level === 'strong'
                            ? 'text-emerald-600'
                            : strength.level === 'medium'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {strength.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {strength.checks.map((c) => (
                        <span
                          key={c.id}
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                            c.ok
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-white text-slate-500'
                          }`}
                        >
                          <Icon name={c.ok ? 'check' : 'minus'} size={9} />
                          <span>{c.label}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {regError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
                >
                  <Icon name="alert" size={14} className="mt-0.5" />
                  <span>{regError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={regBusy}
                tabIndex={isFlipped ? -1 : 0}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#4338ca] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3730a3] disabled:opacity-60"
              >
                {regBusy && (
                  <Icon name="loader" size={15} className="animate-spin" />
                )}
                <span>{regBusy ? 'Creating account...' : 'Register'}</span>
              </button>
            </form>

            <div className="mt-4 border-t border-slate-100 pt-3.5 text-center text-xs text-slate-500">
              Already have an account?{' '}
              <button
                type="button"
                tabIndex={isFlipped ? -1 : 0}
                onClick={flipToLogin}
                className="font-semibold text-[#4338ca] hover:underline"
              >
                Sign in
              </button>
            </div>
          </div>

          {/* BACK FACE: LOGIN */}
          <div
            inert={!isFlipped ? true : undefined}
            className={`auth-flip-face auth-flip-back rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl ${
              !isFlipped ? 'pointer-events-none' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src={appIcon}
                  alt=""
                  className="size-9 shrink-0 rounded-xl object-cover shadow-2xs"
                />
                <div>
                  <h2 className="m-0 text-base font-bold text-[#11131c]">
                    Welcome back
                  </h2>
                  <p className="m-0 text-xs text-slate-500">
                    Sign in to open your dashboard
                  </p>
                </div>
              </div>
              <button
                type="button"
                tabIndex={!isFlipped ? -1 : 0}
                onClick={closeAuthModal}
                aria-label="Close popup"
                className="grid size-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            {loginNotice && (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
              >
                <Icon name="check" size={14} />
                <span>{loginNotice}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="mt-5 space-y-3.5">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Email address
                </label>
                <div className="relative">
                  <Icon
                    name="mail"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="login-email"
                    type="email"
                    tabIndex={!isFlipped ? -1 : 0}
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm text-[#11131c] focus:border-[#4338ca] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Icon
                    name="lock"
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="login-password"
                    type={showLoginPass ? 'text' : 'password'}
                    tabIndex={!isFlipped ? -1 : 0}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-10 text-sm text-[#11131c] focus:border-[#4338ca] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    tabIndex={!isFlipped ? -1 : 0}
                    onClick={() => setShowLoginPass((v) => !v)}
                    aria-label={
                      showLoginPass ? 'Hide password' : 'Show password'
                    }
                    className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-slate-600"
                  >
                    <Icon name={showLoginPass ? 'eyeOff' : 'eye'} size={15} />
                  </button>
                </div>
              </div>

              {loginError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
                >
                  <Icon name="alert" size={14} className="mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loginBusy}
                tabIndex={!isFlipped ? -1 : 0}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#4338ca] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3730a3] disabled:opacity-60"
              >
                {loginBusy && (
                  <Icon name="loader" size={15} className="animate-spin" />
                )}
                <span>{loginBusy ? 'Signing in...' : 'Sign in'}</span>
                {!loginBusy && <Icon name="arrowRight" size={15} />}
              </button>
            </form>

            <div className="mt-4 border-t border-slate-100 pt-3.5 text-center text-xs text-slate-500">
              Need an account?{' '}
              <button
                type="button"
                tabIndex={!isFlipped ? -1 : 0}
                onClick={flipToRegister}
                className="font-semibold text-[#4338ca] hover:underline"
              >
                Register
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

