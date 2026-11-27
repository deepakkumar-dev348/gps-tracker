import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from '../components/ThemeToggle';
import { captureApi, getUploadsBase } from '../api';
import { drawCoordinatesOverlay, encodeStegoOnCanvas } from '../utils/steganography';

export default function Capture() {
  const { user, logout } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const [geo, setGeo] = useState(null);
  const [geoError, setGeoError] = useState('');
  const [note, setNote] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [myCaptures, setMyCaptures] = useState([]);
  const [cameraReady, setCameraReady] = useState(false);

  // Fixed stego key (no UI field) — admin uses the same to decode
  const STEGO_PASSWORD = import.meta.env.VITE_STEGO_PASSWORD || 'gps-stego-key';
  const canCapture = Boolean(geo) && cameraReady && !busy;

  const loadMine = useCallback(async () => {
    try {
      const res = await captureApi.mine();
      setMyCaptures(res.data.captures);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch {
        setError('Camera access denied. Allow camera permission and reload.');
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const refreshGeo = () => {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by this browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => setGeoError(err.message || 'Failed to get location'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    refreshGeo();
  }, []);

  const captureAndUpload = async () => {
    setError('');
    setMessage('');

    if (!geo) {
      setError('GPS coordinates not available yet. Tap Refresh GPS.');
      return;
    }
    if (!cameraReady || !videoRef.current || !canvasRef.current) {
      setError('Camera not ready');
      return;
    }

    setBusy(true);
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const capturedAt = new Date().toISOString();
      drawCoordinatesOverlay(canvas, geo.latitude, geo.longitude, capturedAt);

      const payload = {
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracy: geo.accuracy,
        capturedAt,
        userId: user.id,
        note: note || undefined,
      };

      const blob = await encodeStegoOnCanvas(canvas, payload, STEGO_PASSWORD);
      const url = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });

      const form = new FormData();
      form.append('image', blob, `capture-${Date.now()}.png`);
      form.append('latitude', String(geo.latitude));
      form.append('longitude', String(geo.longitude));
      form.append('accuracy', String(geo.accuracy ?? ''));
      form.append('capturedAt', capturedAt);
      form.append('note', note);

      await captureApi.upload(form);
      setMessage('Image captured, GPS encoded, and uploaded.');
      setNote('');
      await loadMine();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Capture failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="brand">GPS Tracker · User</p>
          <p className="muted small">
            Signed in as {user?.name} ({user?.email})
          </p>
        </div>
        <div className="topbar-actions">
          <ThemeToggle />
          <button type="button" className="btn ghost" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <main className="capture-layout">
        <section className="panel">
          <h2>1. Capture with GPS</h2>
          <p className="muted">
            GPS is captured in the background and only shown on the image (bottom-right), then
            hidden inside the PNG. Capture stays disabled until GPS is ready.
          </p>

          <div className="camera-wrap">
            <video ref={videoRef} playsInline muted className={cameraReady ? '' : 'hidden'} />
            {!cameraReady && <div className="camera-placeholder">Starting camera…</div>}
          </div>
          <canvas ref={canvasRef} className="hidden-canvas" />

          {!geo && (
            <div className="alert error">
              {geoError || 'Waiting for GPS… Allow location access, then try again.'}
              <button type="button" className="btn ghost" style={{ marginLeft: 12 }} onClick={refreshGeo}>
                Retry GPS
              </button>
            </div>
          )}

          <label>
            Note (optional)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Site / job note"
            />
          </label>

          {error && <div className="alert error">{error}</div>}
          {message && <div className="alert success">{message}</div>}

          <button
            type="button"
            className="btn primary wide"
            disabled={!canCapture}
            onClick={captureAndUpload}
            title={!geo ? 'Waiting for GPS coordinates' : !cameraReady ? 'Waiting for camera' : ''}
          >
            {busy
              ? 'Encoding & uploading…'
              : !geo
                ? 'Waiting for GPS…'
                : !cameraReady
                  ? 'Waiting for camera…'
                  : 'Capture + Encode GPS + Upload'}
          </button>

          {previewUrl && (
            <div className="preview">
              <h3>Last capture preview</h3>
              <img src={previewUrl} alt="Encoded capture preview" />
            </div>
          )}
        </section>

        <section className="panel">
          <h2>My uploads</h2>
          {myCaptures.length === 0 ? (
            <p className="muted">No captures yet.</p>
          ) : (
            <ul className="capture-list">
              {myCaptures.map((c) => (
                <li key={c.id}>
                  <img src={`${getUploadsBase()}${c.imageUrl}`} alt="capture" />
                  <div>
                    <p className="muted small">{new Date(c.capturedAt).toLocaleString()}</p>
                    {c.note && <p className="small">{c.note}</p>}
                    <p className="muted small">Coordinates are on the image (bottom-right)</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
