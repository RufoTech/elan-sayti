import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { getUser } from '../api.js';
import ListingCard from '../components/ListingCard.jsx';

export default function MyListings() {
  const [listings, setListings] = useState(null);
  const nav = useNavigate();
  const load = () => api.get('/me/listings').then((r) => setListings(r.data.listings)).catch(() => nav('/auth'));

  useEffect(() => {
    if (!getUser()) return nav('/auth');
    load();
  }, []);

  if (!listings) return <div className="spinner">Yüklənir...</div>;

  const del = async (id) => {
    if (!confirm('Elan silinsin?')) return;
    await api.delete(`/listings/${id}`);
    load();
  };

  return (
    <>
      <div className="row-between" style={{ marginBottom: 16 }}>
        <h1 style={{ fontSize: 22 }}>Elanlarım ({listings.length})</h1>
        <Link to="/yeni" className="btn btn-primary">+ Yeni elan</Link>
      </div>
      {listings.length === 0 ? (
        <div className="empty"><div className="big">📭</div>Hələ elanınız yoxdur</div>
      ) : (
        <div className="grid">
          {listings.map((l) => (
            <div key={l.id}>
              <ListingCard l={l} />
              {l.salehub_managed ? <div className="listing-actions">SaleHub · {({
                active: 'Yayımdadır', in_review: 'Moderasiya gözləyir', removed: 'Silinib', rejected: 'Rədd edilib',
              })[l.status]}</div> : <div className="listing-actions">
                <button className="btn btn-outline" style={{ flex: 1, padding: 8 }}
                  onClick={() => api.put(`/listings/${l.id}`, { status: l.status === 'active' ? 'inactive' : 'active' }).then(load)}>
                  {l.status === 'active' ? 'Deaktiv et' : 'Aktiv et'}
                </button>
                <button className="btn btn-danger" style={{ padding: 8 }} onClick={() => del(l.id)}>Sil</button>
              </div>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
