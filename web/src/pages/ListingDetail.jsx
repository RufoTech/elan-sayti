import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api, { getUser } from '../api.js';
import ListingCard, { fmtPrice, fmtDate } from '../components/ListingCard.jsx';

export default function ListingDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [img, setImg] = useState(0);
  const [phone, setPhone] = useState('');
  const [fav, setFav] = useState(false);

  const [labels, setLabels] = useState({});

  useEffect(() => {
    setData(null); setPhone(''); setImg(0);
    api.get(`/listings/${id}`).then((r) => { setData(r.data); setFav(r.data.isFavorite); })
      .catch(() => setErr('Elan tapılmadı'));
    api.get('/categories').then((r) => {
      const m = {};
      r.data.categories.forEach((c) => (c.children || []).forEach((s) => (s.fields || []).forEach((f) => { m[f.name] = f.label; })));
      setLabels(m);
    }).catch(() => {});
  }, [id]);

  if (err) return <div className="empty"><div className="big">😕</div>{err}</div>;
  if (!data) return <div className="spinner">Yüklənir...</div>;
  const l = data.listing;
  const own = getUser()?.id === l.user_id;

  const toggleFav = async () => {
    if (!getUser()) return (window.location.href = '/auth');
    const r = await api.post(`/listings/${l.id}/favorite`);
    setFav(r.data.favorite);
  };

  return (
    <>
      <div className="detail">
        <div>
          {l.images?.length > 0 && (
            <>
              <img className="detail-img" src={l.images[img]} alt="" />
              {l.images.length > 1 && (
                <div className="thumbs">
                  {l.images.map((u, i) => (
                    <img key={i} src={u} className={`thumb ${i === img ? 'active' : ''}`} onClick={() => setImg(i)} alt="" />
                  ))}
                </div>
              )}
            </>
          )}
          <div className="panel" style={{ marginTop: 16 }}>
            <div className="row-between">
              <h1 style={{ fontSize: 22 }}>{l.title}</h1>
              {l.vip && <span className="vip-badge" style={{ position: 'static' }}>VIP</span>}
            </div>
            {l.attributes && Object.keys(l.attributes).length > 0 && (
              <div style={{ marginTop: 12 }}>
                {Object.entries(l.attributes).filter(([, v]) => v !== '' && v != null).map(([k, v]) => (
                  <div className="meta-row" key={k}><span>{labels[k] || k}</span><b>{v}</b></div>
                ))}
              </div>
            )}
            <div className="desc">{l.description || 'Təsvir yoxdur'}</div>
          </div>
        </div>
        <div>
          <div className="panel">
            <div className="price-big">{fmtPrice(l.price, l.currency)}</div>
            {l.has_phone !== false && (phone ? (
              <a className="btn btn-primary btn-block" href={`tel:${phone}`} style={{ marginBottom: 8 }}>📞 {phone}</a>
            ) : (
              <button className="btn btn-primary btn-block" style={{ marginBottom: 8 }} onClick={() => api.get(`/listings/${l.id}/phone`).then((r) => setPhone(r.data.phone))}>
                Nömrəni göstər
              </button>
            ))}
            {!own && (
              <button className="btn btn-outline btn-block" onClick={toggleFav}>
                {fav ? '❤️ Sevimlilərdən çıxar' : '🤍 Sevimlilərə əlavə et'}
              </button>
            )}
            <div style={{ marginTop: 16 }}>
              <div className="meta-row"><span>Satıcı</span><b>{l.seller_name || 'İstifadəçi'}</b></div>
              <div className="meta-row"><span>Şəhər</span><b>{l.city}</b></div>
              <div className="meta-row"><span>Kateqoriya</span><b>{l.category_name}{l.subcategory_name ? ` — ${l.subcategory_name}` : ''}</b></div>
              <div className="meta-row"><span>Tarix</span><b>{fmtDate(l.created_at)}</b></div>
              <div className="meta-row"><span>Baxış sayı</span><b>👁 {l.views}</b></div>
              <div className="meta-row"><span>Elan №</span><b>{l.id}</b></div>
            </div>
          </div>
        </div>
      </div>
      {data.similar?.length > 0 && (
        <>
          <h2 className="section-title">Oxşar elanlar</h2>
          <div className="grid">{data.similar.map((s) => <ListingCard key={s.id} l={s} />)}</div>
        </>
      )}
    </>
  );
}
