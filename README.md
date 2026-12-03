# Sanctum Discord worker

Sanctum web sitesiyle aynı API'yi kullanan discord.js worker. Görev kuralları, puanlar, katılımcı onayı, yönetici yetkileri ve kalıcı pano ayarları ortak backend'dedir. Bot JSON verisi okumaz/yazmaz ve açılışta ligi sıfırlamaz.

## Kurulum

Node 24 gerekir. `npm ci` çalıştır, `.env.example` üzerinden `.env` oluştur:

- `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`: Discord uygulaması.
- `DISCORD_GUILD_ID`: İzin verilen tek Sanctum sunucusu.
- `BACKEND_URL`: Ortak API adresi; Compose içinde `http://sanctum-backend:3000`.
- `SERVICE_TOKEN`: Backend ile aynı, en az 32 rastgele karakter.
- `SITE_URL`: HTTPS web sitesi adresi.

Sürümün slash komutlarını bir kez `npm run deploy` ile kaydet. Ardından `npm start`. Container her açılışta komut kaydı yapmaz. Sunucu yöneticisi olmak otomatik Sanctum uygulama yöneticiliği sağlamaz; bu yetki backend veritabanındaki Discord ID kaydından gelir.

## Komutlar

```text
/katıl
/hedefler
/hedef-tamamla sira:1 [kisi:@yarışmacı]
/hedef-geri-al sira:1 [kisi:@yarışmacı]
/hedef-ekle ad:"İlk Divine Orb" puan:5 puanlar:"5,3,1" ad_en:"First Divine Orb"
/hedef-duzenle sira:1 alan:name yeni_ad:"Yeni başlık"
/hedef-duzenle sira:1 alan:point yeni_puan:10
/hedef-duzenle sira:1 alan:rewards yeni_puanlar:"8,5,2"
/hedef-sil sira:1
/tablo [kanal:#pano]
```

`/katıl` web admin paneline onay isteği gönderir. Onaylı yarışmacılar varsayılan olarak kendileri, isteğe bağlı olarak başka onaylı yarışmacılar adına görev tamamlayabilir. Tekrarlı bir görevde birden fazla tamamlama varsa geri alınacak kayıt tarih/puan seçicisinden belirlenir. Geri alma, sonraki ödülleri yukarı taşır.

Görev ekleme/düzenleme/silme yalnızca Sanctum uygulama yöneticilerine açıktır. Puan değişimi ve silme, önizleme ve onay gerektirir. Ayrıntılı tekrar sınırları, kişisel/ortak ödüller ve iki dilde açıklamalar web admin panelinden ayarlanır. Basit Discord görev oluşturma, kişi başına bir tamamlama ile başlar.

`/tablo` tek bir görev ve liderlik mesajını kanala sabitler. Kanal belirtmezsen komutu kullandığın kanalı seçer. Aynı kanalda tekrar çalıştırırsan mevcut mesaj güncellenir. Sitedeki ve Discord'daki görev değişiklikleri aynı mesajı günceller. `/hedef-skor` da aynı komutu çalıştırır. Bot hedef kanalda Kanalı Görüntüle, Mesaj Gönder, Bağlantı Yerleştir ve Mesajları Sabitle izinlerine ihtiyaç duyar.

## Docker / Dokploy

```text
docker build -t sanctum-bot .
docker run --env-file .env sanctum-bot
```

Bot port açmaz ve veri volume'ü gerektirmez. Sağlık kontrolü Discord hazır durumunu izler; kapanışta SSE ve Gateway bağlantıları kapatılır. Ortak backend'in `/data` volume'ünü yalnızca backend bağlar. Her repo kendi `compose.yaml` dosyasıyla ayrı bir Dokploy Compose uygulaması olarak çalışır. Ortak `sanctum` ağı backend için `sanctum-backend` DNS adını sağlar.

Eski JSON worker'ını bu sürümü başlatmadan önce durdur. Eski `data/` dosyaları yerinde bırakılır, kullanılmaz ve Docker build context'ine dahil edilmez. Yeni sezon görevleri backend'de boş başlar.

## Doğrulama

Backend repo'sunda `npm run build` ardından `node scripts/test-bot.mjs /absolute/path/to/sanctum-bot` komutunu çalıştır. Testler sahte Discord mesajları ve geçici API kullanır; gerçek Discord'a giriş yapmaz.

Dağıtım: https://github.com/emreksn/sanctum-site/blob/main/docs/deployment.md
Dokploy'da bu repo için ayrı bir Compose uygulaması oluştur ve kökteki compose.yaml dosyasını kullan. Makinede sanctum ağını bir kez oluştur. Komut kaydı container terminalinde node scripts/deploy-commands.js ile yapılır.
