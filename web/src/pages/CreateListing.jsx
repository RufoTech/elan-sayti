import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getUser } from '../api.js';

const CITIES = ['Bakı', 'Gəncə', 'Sumqayıt', 'Mingəçevir', 'Şirvan', 'Naxçıvan', 'Lənkəran', 'Şəki', 'Yevlax', 'Xankəndi', 'Digər'];

export default function CreateListing() {
  const nav = useNavigate();
  const [cats, setCats] = useState([]);
  const [form, setForm] = useState({ title: '', description: '', price: '', currency: 'AZN', city: 'Bakı', phone: '', category_id: '', subcategory_id: '' });
  const [attrs, setAttrs] = useState({});
  const [images, setImages] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!getUser()) { nav('/auth'); return; }
    api.get('/categories').then((r) => setCats(r.data.categories));
    api.get('/auth/me').then((r) => { if (r.data.user.phone) setForm((f) => ({ ...f, phone: r.data.user.phone })); }).catch(() => {});
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setAttr = (k, v) => setAttrs((a) => ({ ...a, [k]: v }));

  const cat = cats.find((c) => c.id === +form.category_id);
  const subs = cat?.children || [];
  const sub = subs.find((s) => s.id === +form.subcategory_id);
  const fields = sub?.fields || [];

  const onCatChange = (e) => {
    setForm((f) => ({ ...f, category_id: e.target.value, subcategory_id: '' }));
    setAttrs({});
  };
  const onSubChange = (e) => {
    setForm((f) => ({ ...f, subcategory_id: e.target.value }));
    setAttrs({});
  };

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true); setErr('');
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('images', f));
      const r = await api.post('/uploads', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setImages((imgs) => [...imgs, ...r.data.urls].slice(0, 10));
    } catch (e2) {
      setErr(e2.response?.data?.error || 'Şəkil yüklənmədi');
    } finally { setUploading(false); e.target.value = ''; }
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await api.post('/listings', {
        ...form,
        category_id: +form.category_id,
        subcategory_id: form.subcategory_id ? +form.subcategory_id : undefined,
        attributes: attrs,
        images,
      });
      nav(`/elan/${r.data.id}`);
    } catch (e2) {
      setErr(e2.response?.data?.error || 'Xəta baş verdi');
    } finally { setBusy(false); }
  };

  const renderField = (f) => {
    const val = attrs[f.name] ?? '';
    const req = f.required ? ' *' : '';
    if (f.type === 'select') {
      return (
        <div className="field" key={f.name}><label>{f.label}{req}</label>
          <select value={val} onChange={(e) => setAttr(f.name, e.target.value)} required={!!f.required}>
            <option value="">Seçin</option>
            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      );
    }
    if (f.type === 'number') {
      return (
        <div className="field" key={f.name}><label>{f.label}{req}</label>
          <input type="number" min={f.min} max={f.max} step={f.step || 1} value={val} onChange={(e) => setAttr(f.name, e.target.value)} required={!!f.required} />
        </div>
      );
    }
    // text — possibly dependent datalist
    let opts = f.options;
    if (f.dependsOn && f.optionsMap) {
      const depVal = attrs[f.dependsOn];
      opts = (depVal && f.optionsMap[depVal]) || [];
    }
    const listId = `dl-${f.name}`;
    return (
      <div className="field" key={f.name}><label>{f.label}{req}</label>
        <input value={val} onChange={(e) => setAttr(f.name, e.target.value)} list={opts?.length ? listId : undefined} required={!!f.required}
          placeholder={f.dependsOn && !attrs[f.dependsOn] ? 'Əvvəlcə marka seçin' : ''} />
        {opts?.length > 0 && (
          <datalist id={listId}>{opts.map((o) => <option key={o} value={o} />)}</datalist>
        )}
      </div>
    );
  };

  return (
    <div className="panel form-grid">
      <h1 style={{ fontSize: 22, marginBottom: 16 }}>Yeni elan</h1>
      {err && <div className="error">{err}</div>}
      <form onSubmit={submit}>
        <div className="row-between" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: 1, marginRight: 8 }}><label>Kateqoriya *</label>
            <select value={form.category_id} onChange={onCatChange} required>
              <option value="">Seçin</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select></div>
          {subs.length > 0 && (
            <div className="field" style={{ flex: 1 }}><label>Alt kateqoriya</label>
              <select value={form.subcategory_id} onChange={onSubChange}>
                <option value="">Seçin</option>
                {subs.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}
              </select></div>
          )}
        </div>

        <div className="field"><label>Başlıq *</label>
          <input value={form.title} onChange={set('title')} required minLength={3} maxLength={120} placeholder="Məs: iPhone 13, 128GB, ideal vəziyyətdə" /></div>

        {fields.length > 0 && (
          <div className="attrs-grid">
            {fields.map(renderField)}
          </div>
        )}

        <div className="field"><label>Təsvir</label>
          <textarea rows={5} value={form.description} onChange={set('description')} placeholder="Ətraflı məlumat yazın — vəziyyət, səbəb, çatdırılma və s." /></div>
        <div className="row-between" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: 1, marginRight: 8 }}><label>Qiymət</label>
            <input type="number" min="0" step="0.01" value={form.price} onChange={set('price')} placeholder="Boş qalsa — razılaşma ilə" /></div>
          <div className="field" style={{ width: 110 }}><label>Valyuta</label>
            <select value={form.currency} onChange={set('currency')}>
              <option>AZN</option><option>USD</option><option>EUR</option>
            </select></div>
        </div>
        <div className="row-between" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: 1, marginRight: 8 }}><label>Şəhər</label>
            <select value={form.city} onChange={set('city')}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field" style={{ flex: 1 }}><label>Əlaqə nömrəsi *</label>
            <input value={form.phone} onChange={set('phone')} required minLength={7} placeholder="050 555 55 55" /></div>
        </div>
        <div className="field"><label>Şəkillər * (maks 10)</label>
          <input type="file" accept="image/*" multiple onChange={onFiles} disabled={uploading} />
          {uploading && <div style={{ fontSize: 13, color: '#6b7280', marginTop: 4 }}>Yüklənir...</div>}
          <div className="img-preview-row">
            {images.map((u, i) => (
              <div key={i} className="img-preview">
                <img src={u} alt="" />
                <button type="button" onClick={() => setImages((imgs) => imgs.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
          </div>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy || uploading || !images.length} style={{ marginTop: 8 }}>
          {busy ? 'Dərc olunur...' : 'Elanı dərc et'}
        </button>
      </form>
    </div>
  );
}
