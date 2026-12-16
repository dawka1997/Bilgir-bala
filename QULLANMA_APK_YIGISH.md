# Bilgir Bala — 2-klass Oqıw sawatlılığı (Mobil Ilova Loyihasi)

Ushbu arxivda **100% internetsiz (offline)** ishlashga moslashtirilgan, 2-sinf qoraqalpoq tili **"Oqıw sawatlılığı"** darsligining barcha **24 ta darsi + Kirish qismi**, elektron kitob o‘qigichi va **topqir.uz** uslubidagi yakka hamda jamoaviy o‘yinlar jamlangan tayyor mobil loyiha joylashgan.

Tashqi CDN (Tailwind va h.k.) bog‘liqliklari olib tashlangan — barcha dizayn (`www/css/style.css`), ikonkalar (`www/icons/`), ma'lumotlar bazasi (`www/js/lessons-data.js`) va o‘yin mantiqi (`www/js/app.js`) loyihaning o‘z ichida joylashgan.

---

## Telefonga o‘rnatiladigan `.APK` faylni olishning 3 ta oson usuli

### 1-USUL (Eng tez — 5 daqiqada, kompyuterga hech qanday dastur o‘rnatmasdan):
1. Arxivni oching va ichidagi faqat **`www`** papkasini https://app.netlify.com/drop saytiga sichqoncha bilan tortib tashlang (bepul ro‘yxatdan o‘tiladi).
2. Netlify sizga `https://....netlify.app` ko‘rinishida tayyor ishlaydigan havola beradi.
3. Shu havolani https://www.pwabuilder.com saytiga kiriting -> **Package for stores** -> **Android** -> **Download Package** tugmasini bosing.
4. Yuklab olingan arxiv ichidan tayyor **`.apk`** (telefonga o‘rnatish uchun) va **`.aab`** (Google Play Market uchun) fayllarini olasiz!

---

### 2-USUL (100% Offline `.APK` — Kompyuterga Android Studio o‘rnatmasdan, GitHub bulutida avtomatik yig‘ish):
Loyiha ichiga maxsus **`.github/workflows/build-apk.yml`** avtomatik robot-skripti joylashtirilgan!
1. https://github.com da yangi bepul repozitoriy oching (masalan, `bilgir-bala`).
2. Ushbu arxiv ichidagi barcha fayl va papkalarni (`package.json`, `capacitor.config.json`, `www/`, `.github/`) shu repozitoriyga yuklang.
3. GitHub sahifangizning yuqorisidagi **Actions** bo‘limiga kiring — u yerda **"Build Offline Android APK (Bilgir Bala)"** jarayoni avtomatik ishga tushadi va ~3 daqiqada yakunlanadi.
4. Jarayon ichiga kirib, pastdagi **Artifacts** bo‘limidan **`Bilgir-Bala-2-klass-Offline-APK`** ni yuklab oling! Bu `.apk` internet umuman yo‘q maktab planshetlari va telefonlarida birinchi ochilgandayoq 100% ishlaydi.

---

### 3-USUL (Dasturchilar uchun — Kompyuterda Android Studio + CapacitorJS orqali yig‘ish):
Kompyuteringizda **Node.js** va **Android Studio** o‘rnatilgan bo‘lsa:
1. Windows’da shunchaki `build-android-windows.bat` faylini ikki marta bosing (yoki terminalda):
   ```bash
   npm install
   npx cap add android
   npx cap sync android
   npx cap open android
   ```
2. Ochilgan **Android Studio** dasturida **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** menyusini bosing va tayyor `.apk` faylni oling!

---

## Jonli diktor ovozlarini (MP3) qo‘shish
Agar 24 ta darsni professional diktorga qoraqalpoq tilida o‘qitib MP3 yozdirsangiz, fayllarni `www/audio/lesson_1.mp3`, `www/audio/lesson_2.mp3` ... `www/audio/lesson_24.mp3` nomi bilan joylashtiring. Ilova buni avtomatik taniydi va o‘quvchiga jonli diktor ovozini eshittiradi!
