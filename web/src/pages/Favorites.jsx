import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getUser } from '../api.js';
import ListingCard from '../components/ListingCard.jsx';

export default function Favorites() {
  const [listings, setListings] = useState(null);
  const nav = useNavigate();
  const load = () => api.get('/me/favorites').then((r) => setListings(r.data.listings)).catch(() => nav('/auth'));

  useEffect(() => {
    if (!getUser()) return nav('/auth');
    load();
  }, []);

  if (!listings) return <div className="spinner">Yüklənir...</div>;

  const unfav = async (id) => { await api.post(`/listings/${id}/favorite`); load(); };

  return (
    <>
      <h1 style={{ fontSize: 22, marginBottom: 16 }}>Sevimlilər ({listings.length})</h1>
      {listings.length === 0 ? (
        <div className="empty"><div className="big">🤍</div>Sevimli elanınız yoxdur</div>
      ) : (
        <div className="grid">{listings.map((l) => <ListingCard key={l.id} l={l} fav onFav={unfav} />)}</div>
      )}
    </>
  );
}
