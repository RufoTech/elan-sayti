import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { getUser } from '../api.js';
import ListingCard from '../components/ListingCard.jsx';

export default function Home() {
  const [cats, setCats] = useState([]);
  const [data, setData] = useState({ listings: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [favs, setFavs] = useState({});

  const params = Object.fromEntries(sp.entries());

  useEffect(() => { api.get('/categories').then((r) => setCats(r.data.categories)); }, []);

  useEffect(() => {
    setLoading(true);
    api.get('/listings', { params }).then((r) => setData(r.data)).finally(() => setLoading(false));
  }, [sp]);

  useEffect(() => {
    if (!getUser()) return;
    api.get('/me/favorites').then((r) => {
      const m = {};
      r.data.listings.forEach((l) => { m[l.id] = true; });
      setFavs(m);
    }).catch(() => {});
  }, []);

  const patch = (kv) => {
    const next = { ...params, ...kv };
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] == null) && delete next[k]);
    setSp(next);
  };

  const toggleFav = async (id) => {
    if (!getUser()) return (window.location.href = '/auth');
    const r = await api.post(`/listings/${id}/favorite`);
    setFavs((f) => ({ ...f, [id]: r.data.favorite }));
  };

  return (
    <>
      <form className="search-bar" onSubmit={(e) => { e.preventDefault(); patch({ q, page: null }); }}>
        <input placeholder="Axtarış — məs. iphone, maşın, mənzil..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" type="submit">Axtar</button>
      </form>

      <div className="cats">
        <button className={`cat-chip ${!params.cat ? 'active' : ''}`} onClick={() => patch({ cat: null, subcat: null, page: null })}>Hamısı</button>
        {cats.map((c) => (
          <button key={c.id} className={`cat-chip ${params.cat === c.slug ? 'active' : ''}`} onClick={() => patch({ cat: params.cat === c.slug ? null : c.slug, subcat: null, page: null })}>
            {c.icon} {c.name} <span className="count-badge">{c.listing_count || ''}</span>
          </button>
        ))}
      </div>

      {params.cat && (() => {
        const activeCat = cats.find((c) => c.slug === params.cat);
        const subs = activeCat?.children || [];
        if (!subs.length) return null;
        return (
          <div className="cats subcats">
            {subs.map((s) => (
              <button key={s.id} className={`cat-chip small ${params.subcat === s.slug ? 'active' : ''}`} onClick={() => patch({ subcat: params.subcat === s.slug ? null : s.slug, page: null })}>
                {s.icon} {s.name} <span className="count-badge">{s.listing_count || ''}</span>
              </button>
            ))}
          </div>
        );
      })()}

      <div className="filters">
        <input placeholder="Şəhər" value={params.city || ''} onChange={(e) => patch({ city: e.target.value, page: null })} />
        <input placeholder="Min qiymət" type="number" value={params.min || ''} onChange={(e) => patch({ min: e.target.value, page: null })} style={{ width: 110 }} />
        <input placeholder="Max qiymət" type="number" value={params.max || ''} onChange={(e) => patch({ max: e.target.value, page: null })} style={{ width: 110 }} />
        <select value={params.sort || ''} onChange={(e) => patch({ sort: e.target.value, page: null })}>
          <option value="">Ən yeni</option>
          <option value="cheap">Əvvəlcə ucuz</option>
          <option value="expensive">Əvvəlcə bahalı</option>
          <option value="views">Ən çox baxılan</option>
        </select>
      </div>

      {loading ? <div className="spinner">Yüklənir...</div> : data.listings.length === 0 ? (
        <div className="empty"><div className="big">🔍</div>Heç nə tapılmadı</div>
      ) : (
        <div className="grid">
          {data.listings.map((l) => <ListingCard key={l.id} l={l} fav={favs[l.id]} onFav={toggleFav} />)}
        </div>
      )}

      {data.pages > 1 && (
        <div className="pager">
          {Array.from({ length: Math.min(data.pages, 10) }, (_, i) => i + 1).map((p) => (
            <button key={p} className={+params.page === p || (!params.page && p === 1) ? 'active' : ''} onClick={() => patch({ page: p })}>{p}</button>
          ))}
        </div>
      )}
    </>
  );
}
