import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/supabase/client';
import { translateError } from '@/utils/errorTranslator';
import { useToast } from '@/hooks/useToast';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      notify('Password updated successfully.', 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="panel" style={{ width: 'min(420px, 100%)', padding: '32px' }}>
        <h1 style={{ fontSize: '22px', marginBottom: '8px' }}>Set new password</h1>
        <p style={{ fontSize: '13.5px', color: 'var(--text-subtle)', marginBottom: '20px' }}>
          Choose a strong password for your HR &amp; Payroll account.
        </p>

        {error && <div className="alert alert-danger" style={{ marginBottom: '14px' }}>{error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="newPass">New password</label>
            <input
              id="newPass"
              type="password"
              className="form-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="confirmPass">Confirm password</label>
            <input
              id="confirmPass"
              type="password"
              className="form-control"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={6}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Updating...' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  );
};

