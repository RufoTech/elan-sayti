# SaleHub və Elan.az

Elan.az inteqrasiyası Pull + Webhook üsulu ilə `sandbox` üçün hazırlanıb. Client ID `elan-sayti-blush-sandbox`, protokol versiyası `1.0`, sxem versiyası `1.0.0`-dır. Scope-lar `claims.read results.write events.write media.read`-dir.

## SaleHub-a göndəriləcək fayllar

- [pilot-mapping.json](server/src/salehub/tests/pilot-mapping.json) razılaşdırılmış pilot şablonudur. SaleHub kateqoriyası `diger-umumi`, xəritə ID-si `elan-diger-umumi`, versiya `1`, Elan.az kateqoriyası `digər/digər-umumi`-dir. Canlı kataloq ID-ləri müvafiq olaraq 11 və 57-dir. Xüsusi sahə yoxdur, 1–10 şəkil qəbul edilir. `SONRA_VERƏCƏYİK` yerinə SaleHub-un verəcəyi release UUID-si yazılmalıdır. Telefon kateqoriyası sonrakı mərhələyə saxlanılıb.
- [error-catalog.json](server/src/salehub/error-catalog.json) biznes xəta kodlarını və təkrar siyasətini göstərir.
- [salehub-categories.json](salehub-categories.json) hazırda yayımdakı Elan.az API-sindən `npm run salehub:categories` ilə ixrac edilmiş 57 kateqoriya və alt kateqoriyadır.
- SaleHub artıq təqdim edilmiş sandbox CSR-i imzalayacaq.

## Worker və yayımlama

Worker üçün seçilən mühit Render Background Worker-dir. Worker və API eyni PostgreSQL bazasına qoşulur. Worker-in mənbə qovluğu `server`, build əmri `npm ci`, start əmri `npm run salehub:worker`-dir. API və worker ilk yayımlamada `SALEHUB_ENABLED=false` və `SALEHUB_PAUSED=true` ilə işləyir. Worker bağlı rejimdə aktiv proses olaraq qalır. Worker xərc razılaşmasından sonra yaradılacaq.

Mövcud sandbox açarı yalnız worker-in Render Secret Files bölməsinə `elan-sayti-blush-sandbox.key` adı ilə əlavə edilir. Worker-də `SALEHUB_KEY_FILE=/etc/secrets/elan-sayti-blush-sandbox.key` təyin edilir. Lokal açar Git-dən istisnadır. [Render Secret Files](https://render.com/docs/configure-environment-variables#secret-files)

SaleHub client sertifikatı, CA zənciri, Gateway və token ünvanları, partner və release ID-ləri və webhook sirri gəldikdən sonra əvvəlcə mTLS bağlantısı yoxlanır. Sonra sandbox xidmətlərində `SALEHUB_ENABLED=true` ilə imzalı webhook yoxlanır və pilot üçün `SALEHUB_PAUSED=false` edilir. Qeydiyyat ünvanı `https://elan-sayti-blush.vercel.app/integrations/salehub/work`-dur. Sirr üçün tərəflərin razılaşdırdığı ayrıca təhlükəsiz kanal istifadə olunur.

## İmkanlar və sınaq vəziyyəti

`account.create`, `account.link`, `account.recheck`, `account.unlink`, `listing.create`, `listing.update`, `listing.remove` və `listing.status` dəstəklənir. Hesab və elan təsdiqi moderatordadır. Elan media limiti maksimum 10 JPEG və ya PNG faylı, hər fayl üçün 8 MiB və 20 meqapikseldir. Əməliyyatlar pulsuz icra yolundan istifadə edir. Satıcının telefon nömrəsi elan üzrə ayrıca razılıqla qəbul edilir və elan silinərkən təmizlənir.

Lokal protokol, PostgreSQL və mTLS smoke testləri, miqrasiya və frontend build keçib. Real SaleHub sandbox sınağı üçün təsdiqlənmiş konfiqurasiya və worker gözlənilir.
