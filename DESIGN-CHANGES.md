# تغييرات هذا الإصدار (v6)

## معدَّلة
- `styles.css` — إعادة بناء نظام الألوان: بنفسجي ليلي داكن (#100B20 / #1B1430 / #7654E8 / #9B7BFF / #55D6E8، نص #F5F1FF و#B9AECF)، توهج خفيف، حدود شفافة مضيئة، ثيم فاتح اختياري.
- `index.html` — عنصر رسالة إعادة الضبط `#resetNotice` + لون `theme-color`.
- `app.js` — إضافة وحدة التصفير المركزي (قبل `enterWithName`)، وحارس صغير داخل `connectRoom`، وتعديل سطرين في زر تبديل المظهر (الافتراضي الآن داكن). لم تُحذف أو تُعاد تسمية أي دالة.
- `database.rules.json` — إضافة فرع `meta/resetVersion` (قراءة عامة، كتابة ممنوعة). قواعد `rooms` كما هي حرفيًا.
- `FIREBASE-SETUP.md` و`README.md` — توثيق.

## جديدة
- `tools/admin-reset.js` — سكربت إداري (Admin SDK) يرفع الرقم المركزي.
- `.gitignore` — يمنع رفع مفاتيح الخدمة.
- `DESIGN-CHANGES.md` (هذا الملف).

## لم تتغير
`words.json` و`config.js` (نفس الـ checksum).
