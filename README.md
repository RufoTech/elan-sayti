# Elan.az — pulsuz elanlar saytı

tap.az tipli ümumi elan saytı: React (Vite) frontend + Node.js (Express + PostgreSQL) backend.

## Xüsusiyyətlər
- E-poçt OTP ilə giriş/qeydiyyat (Resend, yenidən göndərmə limitləri ilə)
- 11 kateqoriya, axtarış, şəhər/qiymət filterləri, sıralama
- Elanlar: şəkillər (Cloudinary), izlənmə sayı, nömrəni göstər, favoritlər
- İstifadəçi paneli: elanlarım, aktiv/deaktiv, silmə

## Qovluqlar
- `server/` — Express API (Render-da deploy)
- `web/` — React SPA (Vercel-də deploy)

## Lokal işə salma
```
cd server && cp .env.example .env  # DATABASE_URL, RESEND_API_KEY, CLOUDINARY_*, JWT_SECRET
npm install && npm start
cd web && npm install && npm run dev
```

## SaleHub

Pull + Webhook adapterinin operator təhvili və qoşulma addımları [SALEHUB-HANDOFF.md](SALEHUB-HANDOFF.md) faylındadır.
Backend-də `npm run salehub:test` protokolu, `npm run salehub:smoke` isə yerli PostgreSQL və mTLS simulyatoru ilə tam axını yoxlayır.
