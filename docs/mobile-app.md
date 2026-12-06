# تطبيق TPAC — آيفون وأندرويد

التطبيق يفتح نفس متجر **thetpac.com**، فأي تعديل تسويه بالموقع أو بالأدمن يوصل للتطبيق فوراً، بدون تحديث من المتجر.
ويضيف شغلات ما يقدر عليها الموقع:

- **إشعارات حقيقية** للآيفون والأندرويد: حالة الطلب، البيعات للمبدعين، والطلبات الجديدة للفريق.
- **روابط thetpac.com تفتح داخل التطبيق**، سواء من الواتساب أو الإنستا أو المتصفح.
- **حفظ ومشاركة الصور** من قائمة المشاركة بالموبايل: صور التصميم وصورة الستوري.
- زر الرجوع بالأندرويد، وشاشة البداية بلوغو TPAC، وصفحة «ماكو إنترنت».
- **حذف الحساب من داخل التطبيق**، وهذا شرط من Apple و Google: حسابي ← معلوماتي ← «حذف حسابي».

> تحتاج بناء جديد ورفع للمتجر **بس** إذا تغيّر الأيقونة أو الاسم أو شي بملفات `ios/` و `android/`.

---

## ١) الحسابات المطلوبة (مرة وحدة)

| | السعر | منين |
|---|---|---|
| **Apple Developer Program** | 99$ بالسنة | تطبيق **Apple Developer** على الآيفون ← Enroll |
| **Google Play Console** | 25$ مرة وحدة | play.google.com/console من المتصفح |
| **Firebase** (لإشعارات الأندرويد) | مجاني | console.firebase.google.com |

⚠️ **حساب Google Play الشخصي الجديد** لازم يسوي «اختبار مغلق» بـ **12 شخص لمدة 14 يوم** قبل ما ينشر للكل. **حساب الشركة** (Organization، يحتاج رقم D-U-N-S) معفي من هذا الشرط.

---

## ٢) الآيفون: من GitHub إلى TestFlight (بدون ماك)

### أ. سجّل التطبيق

1. **Identifier:** من developer.apple.com ← Certificates, IDs & Profiles ← Identifiers ← **+** ← App IDs.
   - Bundle ID: `com.thetpac.app`
   - فعّل: **Push Notifications** و **Associated Domains**
2. **التطبيق:** من appstoreconnect.apple.com ← Apps ← **+** ← New App.
   - الاسم: TPAC
   - Bundle ID: `com.thetpac.app`
   - اللغة الأساسية: Arabic

### ب. مفاتيح البناء (GitHub)

من App Store Connect ← Users and Access ← Integrations ← App Store Connect API ← **+**:
- اختار دور **Admin**
- نزّل ملف ‎`.p8`. ينزل **مرة وحدة بس**، فاحتفظ بيه.

بعدها افتح GitHub ← المستودع ← **Settings ← Secrets and variables ← Actions ← New repository secret** وضيف:

| الاسم | القيمة |
|---|---|
| `APPLE_TEAM_ID` | من developer.apple.com ← Membership ← Team ID |
| `ASC_KEY_ID` | Key ID مال المفتاح |
| `ASC_ISSUER_ID` | Issuer ID (فوق جدول المفاتيح) |
| `ASC_KEY_P8` | نص ملف ‎`.p8` كامل، يبدي بـ `-----BEGIN PRIVATE KEY-----` |

### ج. ابنِ وارفع

GitHub ← **Actions** ← **App · iPhone** ← **Run workflow** ← اكتب رقم النسخة (مثلاً `1.0.0`).

بعد 15–30 دقيقة تطلع النسخة بـ **TestFlight**. نزّل تطبيق TestFlight على آيفونك وجرّب.

### د. إشعارات الآيفون (Vercel)

1. من developer.apple.com ← **Keys** ← **+** ← فعّل **Apple Push Notifications service (APNs)** ← نزّل ملف ‎`.p8`.
2. ضيف بـ Vercel ← Project ← Settings ← **Environment Variables**، وبعدها سوّي Redeploy:

| الاسم | القيمة |
|---|---|
| `APNS_KEY` | نص ملف ‎`.p8` مال الإشعارات |
| `APNS_KEY_ID` | Key ID مال هذا المفتاح |
| `APPLE_TEAM_ID` | نفس الـ Team ID |

### هـ. الإرسال للمراجعة

من App Store Connect ← التطبيق ← النسخة:

- **الصور:** لقطات شاشة آيفون 6.9 إنش. صوّر من TestFlight على آيفونك.
- **الوصف**
- **رابط الخصوصية:** `https://thetpac.com/ar/pages/privacy`
- **رابط الدعم:** `https://thetpac.com/ar/contact`
- **App Privacy:** الاسم، الهاتف، الإيميل، العنوان، معرّف الجهاز للإشعارات.
- **Sign-In Information:** حساب تجريبي يدخل بيه مراجع Apple.

بعدها اضغط **Submit for Review**.

---

## ٣) الأندرويد

### أ. Firebase (للإشعارات)

1. console.firebase.google.com ← Add project ← **TPAC**.
2. **إضافة تطبيق أندرويد:** Add app ← Android ← package: `com.thetpac.app` ← نزّل `google-services.json`.
   - GitHub secret: `GOOGLE_SERVICES_JSON` = نص الملف كامل.
3. **مفتاح الإرسال:** Project settings ← Service accounts ← **Generate new private key**.
   - Vercel env: `FCM_SERVICE_ACCOUNT` = نص ملف JSON كامل.

### ب. نسخة تجريبية (بدون أي حساب)

GitHub ← Actions ← **App · Android** ← Run workflow. بعد ~10 دقايق، من **Artifacts** نزّل `TPAC-android-test-apk` وثبّته على أي أندرويد.

### ج. Google Play

**مفتاح الرفع:** كلّي «سوّيلي مفتاح الرفع للأندرويد» وأجهّزه وأعلّمك تحطه بالـ Secrets:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

بعد ما يتجهّز المفتاح:

1. شغّل **App · Android**، وينطلع ملف `TPAC-android-play-aab`.
2. **أول مرة:** ارفع الملف بيدك من Play Console ← Test and release ← Internal testing.
3. **روابط التطبيق:** من Play Console ← App integrity، انسخ **SHA-256** مال App signing key، وحطه بـ Vercel env بالاسم `ANDROID_CERT_SHA256`.
4. **الرفع التلقائي (اختياري):** حساب خدمة Play API بالـ secret `PLAY_SERVICE_ACCOUNT_JSON`، وبعدها كل تشغيل يرفع النسخة تلقائياً.

---

## ٤) ملاحظات

- **SQL:** شغّل `supabase/add-native-app.sql` بالـ Supabase SQL Editor مرة وحدة. يضيف جدول إشعارات التطبيق وطلبات حذف الحساب.
- **طلبات حذف الحساب:**
  - **الزبون:** ينحذف حسابه فوراً. طلباته تبقى بتفاصيل التوصيل حتى توصله.
  - **المبدع أو موظف:** يوصلك طلب على الإيميل والواتساب، وتحذفه بعد تسوية أرباحه من Supabase ← Authentication.
- **إذا عدّلت صفحة الخصوصية من الأدمن:** ضيف عليها فقرة الإشعارات وحذف الحساب.
- **المستودع عام (public):** لا تحط أي مفتاح بملف داخل المستودع. المفاتيح بس بـ GitHub Secrets و Vercel env.
