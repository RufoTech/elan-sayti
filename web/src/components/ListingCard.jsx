import { Link } from 'react-router-dom';

export const fmtPrice = (p, c) => (p == null ? 'Qiymət razılaşma ilə' : `${Number(p).toLocaleString('az')} ${c || 'AZN'}`);
export const fmtDate = (d) => new Date(d).toLocaleDateString('az', { day: 'numeric', month: 'short' });

export default function ListingCard({ l, fav, onFav }) {
  const img = l.images?.[0];
  return (
    <div className="card">
      {l.vip && <span className="vip-badge">VIP</span>}
      {onFav && (
        <button className="fav-btn" onClick={(e) => { e.preventDefault(); onFav(l.id); }}>
          {fav ? '❤️' : '🤍'}
        </button>
      )}
      <Link to={`/elan/${l.id}`}>
        {img ? <img className="card-img" src={img} alt="" loading="lazy" /> : <div className="card-img" />}
        <div className="card-body">
          <div className="card-title">{l.title}</div>
          <div className="card-price">{fmtPrice(l.price, l.currency)}</div>
          <div className="card-meta">
            <span>{l.city}, {fmtDate(l.created_at)}</span>
            <span>👁 {l.views}</span>
          </div>
        </div>
      </Link>
    </div>
  );
}
