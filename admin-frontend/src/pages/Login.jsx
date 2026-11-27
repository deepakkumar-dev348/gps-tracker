import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from '../components/ThemeToggle';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Admin login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-theme-slot">
        <ThemeToggle />
      </div>
      <form className="auth-card" onSubmit={onSubmit}>
        <p className="brand">GPS Tracker · Admin</p>
        <h1>Admin sign in</h1>
        <p className="muted">Decode password-protected GPS data from user captures.</p>

        {error && <div className="alert error">{error}</div>}

        <label>
          Admin email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />
        </label>

        <label>
          Admin password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>

        <button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Admin sign in'}
        </button>

        <p className="hint">Default: admin@gps.com / admin123</p>
        <p className="hint">Users must use the User app on port 5173</p>
      </form>
    </div>
  );
}
