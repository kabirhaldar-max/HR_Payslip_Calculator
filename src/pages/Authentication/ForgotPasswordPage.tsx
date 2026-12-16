import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/supabase/client';
import { translateError } from '@/utils/errorTranslator';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (err) throw err;
      setSent(true);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="panel" style={{ width: 'min(420px, 100%)', padding: '32px' }}>
        <h1 style={{ fontSize: '22px', marginBottom: '8px' }}>Reset password</h1>
        <p style={{ fontSize: '13.5px', color: 'var(--text-subtle)', marginBottom: '20px' }}>
          Enter your account email and we will send a password reset link.
        </p>

        {error && <div className="alert alert-danger" style={{ marginBottom: '14px' }}>{error}</div>}
        {sent ? (
          <div className="alert alert-success">
            Reset link sent to <strong>{email}</strong>. Check your inbox.
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="resetEmail">Email address</label>
              <input
                id="resetEmail"
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Sending...' : 'Send reset link'}
            </button>
          </form>
        )}

        <div style={{ marginTop: '18px', fontSize: '13px', textAlign: 'center' }}>
          <Link to="/login">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
};

