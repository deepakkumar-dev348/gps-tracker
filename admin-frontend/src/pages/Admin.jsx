import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from '../components/ThemeToggle';
import { captureApi, getUploadsBase } from '../api';

export default function Admin() {
  const { user, logout } = useAuth();
  const [captures, setCaptures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [defaultStegoPassword, setDefaultStegoPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [copied, setCopied] = useState(false);
  const [results, setResults] = useState({});
  const [decodingId, setDecodingId] = useState(null);

  const [file, setFile] = useState(null);
  const [fileResult, setFileResult] = useState(null);
  const [fileBusy, setFileBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await captureApi.all();
      setCaptures(res.data.captures);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load captures');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStegoConfig = useCallback(async () => {
    try {
      const res = await captureApi.stegoConfig();
      setDefaultStegoPassword(res.data.password || '');
    } catch {
      setDefaultStegoPassword('');
    }
  }, []);

  useEffect(() => {
    loadAll();
    loadStegoConfig();
  }, [loadAll, loadStegoConfig]);

  const copyPassword = async () => {
    if (!defaultStegoPassword) return;
    try {
      await navigator.clipboard.writeText(defaultStegoPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const decodeCapture = async (id) => {
    if (!defaultStegoPassword) {
      setResults((prev) => ({ ...prev, [id]: { error: 'Default stego password not loaded' } }));
      return;
    }
    setDecodingId(id);
    try {
      const res = await captureApi.decode(id, defaultStegoPassword);
      setResults((prev) => ({ ...prev, [id]: { data: res.data } }));
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [id]: { error: err.response?.data?.message || 'Decode failed' },
      }));
    } finally {
      setDecodingId(null);
    }
  };

  const decodeUploadedFile = async (e) => {
    e.preventDefault();
    if (!file || !defaultStegoPassword) return;
    setFileBusy(true);
    setFileResult(null);
    try {
      const form = new FormData();
      form.append('image', file);
      form.append('password', defaultStegoPassword);
      const res = await captureApi.decodeFile(form);
      setFileResult({ data: res.data });
    } catch (err) {
      setFileResult({ error: err.response?.data?.message || 'Decode failed' });
    } finally {
      setFileBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="brand">GPS Tracker · Admin</p>
          <p className="muted small">
            Admin · {user?.name} ({user?.email})
          </p>
        </div>
        <div className="topbar-actions">
          <ThemeToggle />
          <button type="button" className="btn ghost" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <main className="admin-layout">
        <section className="panel stego-key-panel">
          <h2>Default steganography password</h2>
          <p className="muted">
            Applied automatically in the background to every user image. Users never see this —
            admin only.
          </p>

          <div className="stego-key-box">
            <code className="stego-key-value">
              {defaultStegoPassword
                ? showPassword
                  ? defaultStegoPassword
                  : '•'.repeat(Math.max(8, defaultStegoPassword.length))
                : 'Loading…'}
            </code>
            <div className="stego-key-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setShowPassword((v) => !v)}
                disabled={!defaultStegoPassword}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={copyPassword}
                disabled={!defaultStegoPassword}
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </section>

        <section className="panel">
          <h2>Decode uploaded PNG</h2>
          <p className="muted">Uses the default stego password above.</p>
          <form className="decode-file" onSubmit={decodeUploadedFile}>
            <label>
              PNG image
              <input
                type="file"
                accept="image/png"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
              />
            </label>
            <button
              type="submit"
              className="btn primary"
              disabled={fileBusy || !defaultStegoPassword}
            >
              {fileBusy ? 'Decoding…' : 'Decode with default password'}
            </button>
          </form>
          {fileResult?.error && <div className="alert error">{fileResult.error}</div>}
          {fileResult?.data && <DecodeResult data={fileResult.data} />}
        </section>

        <section className="panel wide">
          <div className="panel-head">
            <h2>All user captures</h2>
            <button type="button" className="btn ghost" onClick={loadAll}>
              Refresh
            </button>
          </div>

          {error && <div className="alert error">{error}</div>}
          {loading ? (
            <p className="muted">Loading…</p>
          ) : captures.length === 0 ? (
            <p className="muted">No captures yet.</p>
          ) : (
            <div className="admin-grid">
              {captures.map((c) => {
                const result = results[c.id];
                return (
                  <article key={c.id} className="admin-card">
                    <img src={`${getUploadsBase()}${c.imageUrl}`} alt="User capture" />
                    <div className="admin-card-body">
                      <p>
                        <strong>{c.user?.name || 'Unknown'}</strong>
                        <span className="muted"> · {c.user?.email}</span>
                      </p>
                      <p className="small">
                        Stored GPS:{' '}
                        {c.latitude != null
                          ? `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}`
                          : '—'}
                      </p>
                      <p className="muted small">
                        Captured: {new Date(c.capturedAt).toLocaleString()}
                      </p>
                      {c.note && <p className="small">Note: {c.note}</p>}

                      <button
                        type="button"
                        className="btn primary wide"
                        disabled={decodingId === c.id || !defaultStegoPassword}
                        onClick={() => decodeCapture(c.id)}
                      >
                        {decodingId === c.id ? 'Decoding…' : 'Decode with default password'}
                      </button>

                      {result?.error && <div className="alert error">{result.error}</div>}
                      {result?.data && <DecodeResult data={result.data} />}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function DecodeResult({ data }) {
  const d = data.decoded;
  const t = data.timespan;
  return (
    <div className="decode-result">
      <h4>Decoded coordinates</h4>
      <p>
        <strong>
          {Number(d.latitude).toFixed(6)}, {Number(d.longitude).toFixed(6)}
        </strong>
        {d.accuracy != null && <span className="muted"> (±{Math.round(d.accuracy)}m)</span>}
      </p>
      <p className="small">Captured at: {new Date(d.capturedAt).toLocaleString()}</p>
      {t && (
        <p className="small timespan">
          Timespan since capture: <strong>{t.human}</strong>
        </p>
      )}
      {d.note && <p className="small">Note: {d.note}</p>}
      {data.user && (
        <p className="muted small">
          User: {data.user.name} ({data.user.email})
        </p>
      )}
      {d.latitude != null && d.longitude != null && (
        <a
          className="map-link"
          href={`https://www.google.com/maps?q=${d.latitude},${d.longitude}`}
          target="_blank"
          rel="noreferrer"
        >
          Open in Google Maps
        </a>
      )}
    </div>
  );
}
