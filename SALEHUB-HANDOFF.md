# SaleHub və Elan.az

Elan.az inteqrasiyası Pull + Webhook üsulu ilə `sandbox` üçün hazırlanıb. Client ID `elan-sayti-blush-sandbox`, protokol versiyası `1.0`, sxem versiyası `1.0.0`-dır. Scope-lar `claims.read results.write events.write media.read`-dir.

## SaleHub-a göndəriləcək fayllar

- [pilot-mapping.json](server/src/salehub/tests/pilot-mapping.json) razılaşdırılmış pilot şablonudur. SaleHub kateqoriyası `diger-umumi`, xəritə ID-si `elan-diger-umumi`, versiya `1`, Elan.az kateqoriyası `digər/digər-umumi`-dir. Canlı kataloq ID-ləri müvafiq olaraq 11 və 57-dir. Xüsusi sahə yoxdur, 1–10 şəkil qəbul edilir. `SONRA_VERƏCƏYİK` yerinə SaleHub-un verəcəyi release UUID-si yazılmalıdır. Telefon kateqoriyası sonrakı mərhələyə saxlanılıb.
- [error-catalog.json](server/src/salehub/error-catalog.json) biznes xəta kodlarını və təkrar siyasətini göstərir.
- [salehub-categories.json](salehub-categories.json) hazırda yayımdakı Elan.az API-sindən `npm run salehub:categories` ilə ixrac edilmiş 57 kateqoriya və alt kateqoriyadır.
- SaleHub artıq təqdim edilmiş sandbox CSR-i imzalayacaq.

## Pulsuz Render sandbox sınağı

Sandbox sınağı mövcud Render `elan-api` servisində aparılır. `SALEHUB_INLINE_WORKER=true` olduqda API SaleHub işlərini eyni prosesdə icra edir. İlk deploy `SALEHUB_ENABLED=false` və `SALEHUB_PAUSED=true` ilə aparılır. Render Free xidməti 15 dəqiqə daxil olan trafik almadıqda yuxuya gedir. Sınaqdan əvvəl `/api/health` endpoint-i ilə API-ni oyatmaq olar. [Render Free planı](https://render.com/docs/free)

Bu rejimdə sertifikat, CA zənciri, pilot xəritəsi və mövcud sandbox açarı `elan-api` servisinin Render Secret Files bölməsindən oxunur. Açar üçün `SALEHUB_KEY_FILE=/etc/secrets/elan-sayti-blush-sandbox.key` verilir. Lokal açar Git-dən istisnadır. [Render Secret Files](https://render.com/docs/configure-environment-variables#secret-files)

SaleHub paketi ilə mTLS və `whoami` lokal olaraq yoxlanıb. Render konfiqurasiyasında `SALEHUB_ENV=sandbox`, `SALEHUB_DATA_KEY`, təhlükəsiz `JWT_SECRET` və təsdiqlənmiş moderator üçün `SALEHUB_MODERATOR_IDS` də verilir. Ardınca `SALEHUB_ENABLED=true` ilə imzalı webhook yoxlanır və pilot üçün `SALEHUB_PAUSED=false` edilir. Qeydiyyat ünvanı `https://elan-sayti-blush.vercel.app/integrations/salehub/work`-dur. Sınaq bitəndə `SALEHUB_ENABLED=false` və `SALEHUB_PAUSED=true` təyin edilir.

## İmkanlar və sınaq vəziyyəti

`account.create`, `account.link`, `account.recheck`, `account.unlink`, `listing.create`, `listing.update`, `listing.remove` və `listing.status` dəstəklənir. Hesab və elan təsdiqi moderatordadır. Elan media limiti maksimum 10 JPEG və ya PNG faylı, hər fayl üçün 8 MiB və 20 meqapikseldir. Əməliyyatlar pulsuz icra yolundan istifadə edir. Satıcının telefon nömrəsi elan üzrə ayrıca razılıqla qəbul edilir və elan silinərkən təmizlənir.

Lokal protokol, PostgreSQL və mTLS smoke testləri, miqrasiya və frontend build keçib. Real SaleHub elan sınağı üçün Render konfiqurasiyası və moderator ID-si gözlənilir.
