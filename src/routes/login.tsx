import * as React from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Activity, Lock, Mail, User } from 'lucide-react'
import { Button, Card, CardContent, CardHeader, CardTitle, Input, SectionLabel } from '~/components/ui'
import { loginGoogleFn, loginPasswordFn, registerPasswordFn } from '~/server/functions'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const navigate = useNavigate()
  const [mode, setMode] = React.useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = React.useState('admin@skylinerealty.ai')
  const [password, setPassword] = React.useState('admin123')
  const [name, setName] = React.useState('')
  const [googleEmail, setGoogleEmail] = React.useState('')
  const [showGoogleModal, setShowGoogleModal] = React.useState(false)
  const [error, setError] = React.useState('')
  const [loading, setLoading] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'signin') {
        await loginPasswordFn({ data: { email, password } })
      } else {
        await registerPasswordFn({ data: { email, password, name } })
      }
      await navigate({ to: '/' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const targetEmail = googleEmail.trim() || 'advisor.google@skylinerealty.ai'
      await loginGoogleFn({
        data: {
          email: targetEmail,
          name: targetEmail.split('@')[0].replace(/[._]/g, ' '),
        },
      })
      await navigate({ to: '/' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#134E4A] text-[#22D3EE] shadow-md">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight">OmniVoice AI</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Multilingual Real-Estate Voice Agent Platform · Skyline Realty
          </p>
        </div>

        <Card>
          <CardHeader>
            <SectionLabel>{mode === 'signin' ? 'Authenticated Access' : 'Create Advisor Account'}</SectionLabel>
            <CardTitle>{mode === 'signin' ? 'Sign in to continue' : 'Register your account'}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Full Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-[var(--color-muted-foreground)]" />
                    <Input
                      className="pl-9"
                      placeholder="Priya Nair"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-[var(--color-muted-foreground)]" />
                  <Input
                    type="email"
                    className="pl-9"
                    placeholder="you@skylinerealty.ai"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-[var(--color-muted-foreground)]" />
                  <Input
                    type="password"
                    className="pl-9"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Please wait...' : mode === 'signin' ? 'Sign in with Email' : 'Create Account'}
              </Button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[var(--color-border)]" />
              <span className="mx-3 text-[11px] uppercase tracking-wider text-[var(--color-muted-foreground)]">
                or
              </span>
              <div className="flex-grow border-t border-[var(--color-border)]" />
            </div>

            {!showGoogleModal ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setShowGoogleModal(true)}
              >
                Continue with Google
              </Button>
            ) : (
              <form onSubmit={handleGoogleSignIn} className="space-y-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-muted)] p-3">
                <label className="text-xs font-medium">Google Account Email</label>
                <Input
                  type="email"
                  placeholder="advisor@gmail.com"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="submit" size="sm" className="flex-1" disabled={loading}>
                    Confirm Google Sign-In
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowGoogleModal(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            <div className="flex items-center justify-between pt-2 text-xs text-[var(--color-muted-foreground)]">
              <button
                type="button"
                onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
                className="font-medium text-[#06B6D4] hover:underline cursor-pointer"
              >
                {mode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
              </button>
              <span>Admin: admin@skylinerealty.ai / admin123</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
