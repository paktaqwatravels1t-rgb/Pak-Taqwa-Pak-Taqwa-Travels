import React, { useState } from 'react';
import { LOGO_DATA_URI } from '../utils/constants';

interface LoginScreenProps {
  isCloudMode: boolean;
  onLogin: (identifier: string, password: string) => Promise<void>;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ isCloudMode, onLogin }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onLogin(identifier, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  function fillPreview(id: string, pw: string) {
    setIdentifier(id);
    setPassword(pw);
    setError('');
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo-box">
          <img src={LOGO_DATA_URI} alt="Pak Taqwa Travels & Tours" />
        </div>
        <h1 className="login-title">Pak Taqwa Deposits</h1>
        <p className="login-sub">Sign in with your authorized account to continue</p>

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="login-identifier">
              Email or Username <span className="req">*</span>
            </label>
            <input
              id="login-identifier"
              className="input"
              type="text"
              autoComplete="username"
              placeholder="e.g. admin@paktaqwa.com or haroon"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="login-password">
              Password <span className="req">*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                style={{ paddingRight: 64 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{
                  position: 'absolute',
                  right: 6,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  padding: '4px 9px',
                  fontSize: 11,
                }}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
            disabled={loading}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        {!isCloudMode && (
          <div className="preview-accounts-box">
            <div className="preview-accounts-title">
              Preview Accounts (Connect Supabase keys in .env for Cloud Sync)
            </div>
            <button
              type="button"
              className="preview-account-btn"
              onClick={() => fillPreview('admin@paktaqwa.com', 'Admin@123')}
            >
              <span>
                <strong>Admin</strong> (Full Access)
              </span>
              <span style={{ fontFamily: 'var(--mono)', color: 'var(--fg-muted)' }}>
                admin@paktaqwa.com
              </span>
            </button>
            <button
              type="button"
              className="preview-account-btn"
              onClick={() => fillPreview('assistant1@paktaqwa.com', 'Pass@123')}
            >
              <span>
                <strong>Assistant 1</strong> (Haroon)
              </span>
              <span style={{ fontFamily: 'var(--mono)', color: 'var(--fg-muted)' }}>
                assistant1@paktaqwa.com
              </span>
            </button>
            <button
              type="button"
              className="preview-account-btn"
              onClick={() => fillPreview('assistant2@paktaqwa.com', 'Pass@123')}
            >
              <span>
                <strong>Assistant 2</strong> (Zubair)
              </span>
              <span style={{ fontFamily: 'var(--mono)', color: 'var(--fg-muted)' }}>
                assistant2@paktaqwa.com
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
