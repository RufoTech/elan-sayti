import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { setSession } from '../api.js';

export default function Auth() {
  const [mode, setMode] = useState('login'); // login | register | otp
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const nav = useNavigate();
  const timer = useRef();

  useEffect(() => {
    if (cooldown <= 0) return;
    timer.current = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer.current);
  }, [cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      if (mode === 'otp') {
        const r = await api.post('/auth/verify', { email, code });
        setSession(r.data.token, r.data.user);
        window.refreshAuth?.();
        nav('/');
        return;
      }
      const payload = mode === 'register' ? { email, name, phone } : { email };
      const r = await api.post(`/auth/${mode}`, payload);
      setInfo(r.data.message || 'Kod göndərildi');
      setMode('otp');
      setCooldown(60);
    } catch (e2) {
      setErr(e2.response?.data?.error || 'Xəta baş verdi');
      if (e2.response?.data?.retryAfterSec) setCooldown(e2.response.data.retryAfterSec);
    } finally { setBusy(false); }
  };

  const resend = async () => {
    setErr('');
    try {
      await api.post('/auth/resend', { email });
      setInfo('Kod yenidən göndərildi');
      setCooldown(60);
    } catch (e2) {
      setErr(e2.response?.data?.error || 'Xəta baş verdi');
      if (e2.response?.data?.retryAfterSec) setCooldown(e2.response.data.retryAfterSec);
    }
  };

  return (
    <div className="panel auth-box">
      {mode !== 'otp' ? (
        <>
          <h1>{mode === 'login' ? 'Giriş' : 'Qeydiyyat'}</h1>
          <p className="sub">E-poçtunuza təsdiq kodu göndəriləcək — şifrə lazım deyil</p>
          {err && <div className="error">{err}</div>}
          <form onSubmit={submit}>
            {mode === 'register' && (
              <>
                <div className="field"><label>Ad, soyad</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} placeholder="Adınız" /></div>
                <div className="field"><label>Telefon</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="050 555 55 55" /></div>
              </>
            )}
            <div className="field"><label>E-poçt</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="adiniz@mail.com" /></div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Göndərilir...' : 'Kod göndər'}</button>
          </form>
          <div className="switch-auth">
            {mode === 'login' ? (
              <>Hesabın yoxdur? <button className="link-btn" onClick={() => { setMode('register'); setErr(''); }}>Qeydiyyatdan keç</button></>
            ) : (
              <>Hesabın var? <button className="link-btn" onClick={() => { setMode('login'); setErr(''); }}>Daxil ol</button></>
            )}
          </div>
        </>
      ) : (
        <>
          <h1>Təsdiq kodu</h1>
          <p className="sub"><b>{email}</b> ünvanına 6 rəqəmli kod göndərdik</p>
          {err && <div className="error">{err}</div>}
          {info && <div className="success">{info}</div>}
          <form onSubmit={submit}>
            <div className="field">
              <input className="otp-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required inputMode="numeric" autoFocus placeholder="——————" />
            </div>
            <button className="btn btn-primary btn-block" disabled={busy || code.length !== 6}>{busy ? 'Yoxlanılır...' : 'Təsdiqlə'}</button>
          </form>
          <div className="resend-row">
            <button className="link-btn" onClick={() => { setMode('login'); setErr(''); setInfo(''); }}>← Geri</button>
            <button className="link-btn" onClick={resend} disabled={cooldown > 0}>
              {cooldown > 0 ? `Yenidən göndər (${cooldown}s)` : 'Yenidən göndər'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
