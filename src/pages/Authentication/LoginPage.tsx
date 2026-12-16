import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { translateError } from '@/utils/errorTranslator';
import { PMI_LOGO_DATA_URL } from '@/assets/pmiLogo';

export const LoginPage: React.FC = () => {
  const { session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (session && isSupabaseConfigured) {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSignUp) {
        const { error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split('@')[0], role: 'hr_admin' },
            emailRedirectTo: `${window.location.origin}/login`,
          },
        });
        if (signUpErr) throw signUpErr;
        setMessage('Account created! Please check your email to verify your account, or sign in if email confirmation is disabled.');
        setIsSignUp(false);
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        navigate(from, { replace: true });
      }
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'var(--bg-app)',
      }}
    >
      <div className="panel" style={{ width: 'min(430px, 100%)', padding: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '22px' }}>
          <img src={PMI_LOGO_DATA_URL} alt="PMI Solutions" style={{ width: '74px', height: '36px', objectFit: 'contain' }} />
          <div style={{ height: '24px', width: '1px', background: 'var(--border-default)' }} />
          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)' }}>HR &amp; Payroll</span>
        </div>

        <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>
          {isSignUp ? 'Create HR account' : 'Sign in to HR Portal'}
        </h1>
        <p style={{ fontSize: '13.5px', color: 'var(--text-subtle)', marginBottom: '20px' }}>
          {isSignUp
            ? 'Register your PMI Solutions HR workspace account.'
            : 'Enter your credentials to access payroll, employees, and bulk uploads.'}
        </p>

        {!isSupabaseConfigured && (
          <div className="alert alert-warning" style={{ marginBottom: '16px' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Supabase not configured</strong>
              <p style={{ marginTop: '4px', fontSize: '12.5px' }}>
                Copy <code>.env.example</code> to <code>.env</code> and add your <code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code>, then run the SQL migrations in <code>supabase/migrations/</code>.
              </p>
            </div>
          </div>
        )}

        {error && <div className="alert alert-danger" style={{ marginBottom: '16px' }}>{error}</div>}
        {message && <div className="alert alert-success" style={{ marginBottom: '16px' }}>{message}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
          {isSignUp && (
            <div className="form-group">
              <label className="form-label" htmlFor="fullName">Full name</label>
              <input
                id="fullName"
                className="form-control"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Priya Sharma"
                required
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="email">Work email</label>
            <input
              id="email"
              type="email"
              className="form-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hr@pmisolutions.in"
              required
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              className="form-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
            />
          </div>

          {!isSignUp && (
            <div style={{ textAlign: 'right', fontSize: '12.5px' }}>
              <Link to="/forgot-password">Forgot password?</Link>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%' }}>
            <LogIn size={16} />
            {submitting ? 'Please wait...' : isSignUp ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <div style={{ marginTop: '18px', textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
          {isSignUp ? 'Already have an account?' : 'Need an account?'}{' '}
          <button
            type="button"
            className="btn-ghost"
            style={{ color: 'var(--color-navy)', fontWeight: 600, padding: '2px 6px' }}
            onClick={() => {
              setIsSignUp((v) => !v);
              setError('');
              setMessage('');
            }}
          >
            {isSignUp ? 'Sign in' : 'Register'}
          </button>
        </div>
      </div>
    </div>
  );
};

