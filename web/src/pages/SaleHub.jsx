import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { getUser } from '../api.js';

export function SaleHubLink() {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await api.post('/salehub/confirm-link', { correlation_token: token.trim() });
      setToken('');
      setMessage('Hesabın bağlanması moderator təsdiqini gözləyir.');
    } catch (error) {
      setMessage(error.response?.status === 409 ? 'Kod etibarsızdır və ya artıq istifadə olunub.' : 'Hazırda təsdiqləmək mümkün olmadı.');
    } finally { setBusy(false); }
  }

  return <section className="panel auth-box">
    <h1>SaleHub hesabını bağla</h1>
    {getUser() ? <form onSubmit={submit}>
      <label htmlFor="salehub-code">SaleHub panelindəki birdəfəlik kod</label>
      <input id="salehub-code" type="password" autoComplete="off" value={token}
        onChange={event => setToken(event.target.value)} required maxLength={256} />
      <button className="btn btn-primary" disabled={busy}>Bağlanmanı təsdiqlə</button>
    </form> : <Link to="/auth">Elan.az hesabına daxil ol</Link>}
    {message && <p role="status">{message}</p>}
  </section>;
}

export function SaleHubModeration() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState([]);
  const load = () => api.get('/salehub/moderation').then(result => setData(result.data)).catch(() => {
    setError('Moderasiya siyahısına giriş mümkün olmadı.');
  });

  useEffect(() => { if (getUser()) load(); }, []);
  useEffect(() => () => photos.forEach(URL.revokeObjectURL), [photos]);

  async function inspect(item) {
    setBusy(true);
    setError('');
    const urls = [];
    try {
      for (let position = 0; position < item.photo_count; position++) {
        const result = await api.get('/salehub/moderation/media/' + item.external_listing_id + '/' + position, { responseType: 'blob' });
        urls.push(URL.createObjectURL(result.data));
      }
      setPhotos(urls);
    } catch {
      urls.forEach(URL.revokeObjectURL);
      setError('Elanın şəkillərini açmaq mümkün olmadı.');
    } finally { setBusy(false); }
  }

  async function decide(kind, id, approved, revision) {
    setBusy(true);
    setError('');
    try {
      await api.post('/salehub/moderation/' + kind + '/' + id, { approved, revision });
      setPhotos([]);
      await load();
    } catch {
      setError('Qərar qeydə alınmadı. Siyahını yeniləyin.');
    } finally { setBusy(false); }
  }

  return <section className="panel">
    <h1>SaleHub moderasiyası</h1>
    {!getUser() && <Link to="/auth">Elan.az hesabına daxil ol</Link>}
    {error && <p role="alert">{error}</p>}
    {data && <>
      <h2>Hesablar</h2>
      {data.accounts.length === 0 && <p>Gözləyən hesab yoxdur.</p>}
      {data.accounts.map(item => <div key={item.account_ref}>
        <p>{item.operation === 'account.create' ? 'Yeni hesab' : item.confirmed ? 'Hesab sahibi təsdiqləyib' : 'Hesab sahibinin təsdiqi gözlənilir'} · {item.account_ref}</p>
        <button className="btn btn-primary" disabled={busy || (item.operation === 'account.link' && !item.confirmed)}
          onClick={() => decide('account', item.account_ref, true)}>Təsdiqlə</button>
        <button className="btn btn-outline" disabled={busy} onClick={() => decide('account', item.account_ref, false)}>Rədd et</button>
      </div>)}
      <h2>Elanlar</h2>
      {data.listings.length === 0 && <p>Gözləyən elan yoxdur.</p>}
      {data.listings.map(item => <div key={item.external_listing_id}>
        <h3>{item.title}</h3>
        <p>{item.description}</p>
        <p>{item.price} {item.currency}</p>
        {item.photo_count > 0 && <button className="btn btn-outline" disabled={busy} onClick={() => inspect(item)}>Şəkillərə bax</button>}
        <button className="btn btn-primary" disabled={busy}
          onClick={() => decide('listing', item.external_listing_id, true, Number(item.revision))}>Yayımla</button>
        <button className="btn btn-outline" disabled={busy}
          onClick={() => decide('listing', item.external_listing_id, false, Number(item.revision))}>Rədd et</button>
      </div>)}
      {photos.map((url, index) => <img key={url} className="detail-img" src={url} alt={'Elan şəkli ' + (index + 1)} />)}
    </>}
  </section>;
}
