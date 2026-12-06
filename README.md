# احفظ مفردات B1 بسهولة

موقع ثابت (HTML/CSS/JS) يعمل على GitHub Pages بدون خادم. المذاكرة بنظام التكرار المتباعد: الكلمة الصحيحة تعود بعد 1 ثم 2 ثم 4 ثم 8 ثم 16 يومًا، والخاطئة تعود في نفس الجلسة.

## النشر على GitHub Pages
1. أنشئ مستودعًا جديدًا وارفع محتويات هذا المجلد.
2. Settings ثم Pages ثم Branch: main ثم Save. يظهر الرابط بعد دقائق.

## التشغيل محليًا
`python3 -m http.server 8000` ثم افتح http://localhost:8000 (الفتح المباشر للملف لا يحمّل words.json).

## الوصول إلى 4000 كلمة
الملف الحالي فيه 240 كلمة. الكلمات مولّدة تعليميًا وليست من Langeek أو أي كتاب.
```
export ANTHROPIC_API_KEY=مفتاحك
python3 scripts/generate_words.py --target 4000   # يضيف كلمات لكل موضوع (قابل للاستئناف)
python3 scripts/generate_words.py --enrich        # يضيف شرحًا عاميًا مصريًا وحيلة حفظ لكل كلمة
```
راجع عينة من الكلمات الجديدة قبل النشر، فالتوليد الآلي قد يخطئ في بعض الترجمات.

## الصوت البشري
المتصفح يستخدم صوت الجهاز احتياطيًا. للصوت الحقيقي ولّد ملف mp3 لكل كلمة (الكلمة ثم الشرح بالعربي ثم المثال):
```
export OPENAI_API_KEY=مفتاحك && python3 scripts/generate_audio.py --provider openai
# أو ElevenLabs (يدعم وسوم مثل [laughs] مع eleven_v3)
export ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... && python3 scripts/generate_audio.py --provider elevenlabs
```
تُحفظ الملفات في `audio/<id>.mp3` وتُشغَّل تلقائيًا بزر 🎭. المشاعر والضحك تعتمد على الخدمة ولا تُضمن في كل كلمة. 4000 ملف حجمها كبير، فتأكد من حدود GitHub (يُفضّل أقل من 1 جيجابايت).

## التوليد التلقائي بدون جهازك (GitHub Actions)
1. في المستودع: Settings ثم Secrets and variables ثم Actions، وأضف `OPENAI_API_KEY` (للصوت) و`ANTHROPIC_API_KEY` (للكلمات).
2. تبويب Actions ثم Generate content ثم Run workflow.
3. نفّذ بالترتيب: `words` ثم `enrich` ثم `audio`. الصوت 300 ملف في كل تشغيل، فكرر التشغيل حتى يكتمل المجلد `audio/`. كل تشغيل يكمل من حيث توقف.
