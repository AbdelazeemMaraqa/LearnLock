<p align="center"><img src="build/icon.png" width="128" alt="LearnLock"></p>

<h1 align="center">LearnLock</h1>

<p align="center"><a href="README.md">English</a> · <b>العربية</b></p>

<div dir="rtl">

جلسة تعلّم يومية مركّزة مع مدرّس ذكاء اصطناعي، تعمل على macOS وWindows وLinux.

كل يوم تحصل على موضوع واحد من خطتك التعليمية: **درس** قصير، و**تمرين** عملي اختياري، و**اختبار** سريع، ومدرّس يمكنك سؤاله في أي وقت. أثناء الجلسة يتولّى LearnLock الشاشة حتى تركّز فعلاً، وأنت تختار مدى صرامة ذلك.

- **ابدأ متى ما ناسبك.** لكل يوم تعلّم نافذة زمنية، مثلاً 09:00–18:00. ابدأ جلسة اليوم في أي وقت داخلها، وإن لم تبدأ قبل الموعد النهائي تبدأ الجلسة تلقائياً.
- **إيقاف مؤقت وتمديد.** أوقف الجلسة مؤقتاً، فتتحرّر الشاشة، ضمن رصيد محدد لكل جلسة. وأضف وقتاً (+10 دقائق) عند الحاجة.
- **انتهى الوقت؟ القرار لك.** عند انتهاء المؤقت تظهر نافذة تسألك: **تمديد** الوقت، أو **حفظ إجاباتك والإكمال غداً**. إن لم تختر، تُحفظ إجاباتك تلقائياً. الإجابات وكود التمرين والمحادثة تُحفظ أولاً بأول أيضاً.
- **كل شيء قابل للتخصيص.** مدة الجلسة، طول الدرس، عدد أسئلة الاختبار وأنواعها (اختيار من متعدد، صح/خطأ، إجابة قصيرة، كود)، علامة النجاح، حدود التمديد والإيقاف المؤقت، أيام التعلّم، وقوة القفل.
- **اختر الذكاء الاصطناعي الذي تريده.** Claude Code CLI (اشتراك Claude)، أو Anthropic API، أو OpenAI API، أو Google Gemini، أو أي خادم متوافق مع OpenAI (OpenRouter، Groq، Together، DeepSeek، Mistral، Ollama، LM Studio…).
- **خطتك التعليمية الخاصة.** استخدم المسار المدمج *Senior Backend / Team Lead*، أو دع الذكاء الاصطناعي **يبني خطة من أهدافك**، أو **ارفع خطتك الخاصة** (ملفات Markdown أو النصوص يقسّمها الذكاء الاصطناعي إلى جلسات يومية، وملفات JSON تُستخدم كما هي). يمكنك مراجعتها وتعديلها قبل الحفظ.

## التثبيت

حمّل أحدث نسخة لنظامك من صفحة **[Releases](../../releases)**:

| النظام | الملف | ملاحظات |
|---|---|---|
| macOS (Apple Silicon / Intel) | `LearnLock-x.y.z-arm64.dmg` / `LearnLock-x.y.z.dmg` | التطبيق غير موقّع رقمياً بعد. عند أول تشغيل: **انقر بالزر الأيمن على التطبيق ← Open ← Open**. إن ظهرت رسالة أن التطبيق تالف، نفّذ في Terminal: `xattr -cr /Applications/LearnLock.app` |
| Windows 10/11 | `LearnLock-Setup-x.y.z.exe` | قد يحذّر SmartScreen من ناشر غير معروف: **More info ← Run anyway** |
| Ubuntu / Debian | `learnlock_x.y.z_amd64.deb` | `sudo apt install ./learnlock_x.y.z_amd64.deb` |
| توزيعات Linux أخرى | `LearnLock-x.y.z.AppImage` | `chmod +x LearnLock-*.AppImage && ./LearnLock-*.AppImage` |

عند أول تشغيل، يطلب منك معالج إعداد قصير ما يلي:

1. **عنك**: دورك الوظيفي، التقنيات التي تستخدمها، أهدافك، نقاط ضعفك، ولغة المدرّس (الإنجليزية، مزيج عربي/إنجليزي، العربية، أو تعليمات خاصة بك).
2. **مزوّد الذكاء الاصطناعي**: اختر واحداً واضغط **Test connection**.
3. **الخطة التعليمية**: المدمجة، أو مبنية بالذكاء الاصطناعي من أهدافك، أو مرفوعة منك.
4. **الجدول**: أيام التعلّم، وبداية النافذة الزمنية، والموعد النهائي.
5. **الجلسة والاختبار**: المدة، طول الدرس، عدد الأسئلة وأنواعها، حدود الإيقاف المؤقت والتمديد.
6. **الرمز الرئيسي (Master code)**: طريقة الخروج الطارئ من الجلسة دون اجتياز الاختبار. كل استخدام له يُسجَّل.

بعدها يعمل LearnLock من شريط القوائم (macOS، أيقونة القفل) أو من علبة النظام (Windows/Linux). انقر عليه لبدء جلسة اليوم، أو فتح لوحة التحكم، أو تغيير الإعدادات.

## مزوّدو الذكاء الاصطناعي

| المزوّد | ما تحتاجه |
|---|---|
| Claude Code CLI | ثبّت [Claude Code](https://claude.com/claude-code) وشغّل `claude` مرة واحدة لتسجيل الدخول. يستخدم اشتراكك في Claude. النموذج: اتركه فارغاً، أو `sonnet` / `opus`. |
| Anthropic API | مفتاح API من console.anthropic.com. النموذج الافتراضي: `claude-opus-5-5`، ويعمل أي معرّف نموذج Claude. |
| OpenAI API | مفتاح API من platform.openai.com. حدّد النموذج الذي تريد استخدامه. |
| Google Gemini | مفتاح API من aistudio.google.com. النموذج الافتراضي: `gemini-2.5-pro`. |
| متوافق مع OpenAI | رابط أساسي (Base URL) ونموذج، ومفتاح إن كان الخادم يتطلبه. أمثلة: `https://openrouter.ai/api/v1`، `https://api.groq.com/openai/v1`، Ollama `http://localhost:11434/v1`. |

مفاتيح API تُشفَّر عبر سلسلة مفاتيح نظامك (Electron `safeStorage`) ولا تُخزَّن أبداً كنص مكشوف. على Linux يتطلب ذلك وجود keyring مثل GNOME Keyring أو KWallet. يمكنك أيضاً تمرير المفاتيح عبر متغيرات البيئة `ANTHROPIC_API_KEY` أو `OPENAI_API_KEY` أو `GEMINI_API_KEY`.

## صيغة الخطة التعليمية (رفع JSON)

</div>

```json
{
  "title": "Frontend senior track",
  "context": "React + TypeScript. Prefer examples from an e-commerce app.",
  "phases": [{ "phase": 1, "name": "React internals" }],
  "sessions": [
    { "id": "S001", "phase": 1, "title": "Reconciliation & keys", "objectives": ["how diffing works", "why keys matter"], "type": "learn" },
    { "id": "S002", "phase": 1, "title": "Practice: memoization", "objectives": ["fix a slow list"], "type": "practice", "practiceKind": "js" }
  ]
}
```

<div dir="rtl">

- قيمة `type` واحدة من: `learn | practice | mock | review`.
- قيمة `practiceKind` واحدة من: `php | sql | js | python | design | verbal`.
- زر **Export JSON** (في تبويب Roadmap) يحفظ خطتك الحالية لتشاركها مع فريقك.

كود التمارين يعمل محلياً على جهازك:

- **SQL** يعمل على SQLite مدمج في التطبيق.
- **JavaScript** يعمل على Node المدمج في التطبيق.
- **PHP** و**Python** يستخدمان المفسّرات المثبّتة على جهازك.
- تمارين **التصميم** و**الشرح الشفهي** يراجعها المدرّس.

## قوة القفل وملاحظات حسب النظام

- **صارم (Strict)**، الافتراضي على macOS وWindows: نافذة ملء الشاشة بوضع kiosk على كل الشاشات. تُمنع اختصارات التنقل بين التطبيقات الشائعة ويُعاد التركيز إلى التطبيق.
- **مرن (Soft)**، الافتراضي على Linux: نافذة ملء الشاشة تبقى فوق كل النوافذ فقط.
- لا يوجد قفل لا يمكن تجاوزه دون إدارة الأجهزة: زر التشغيل، أو حساب مستخدم آخر، أو Task Manager، أو TTY ما زالت تعمل. الهدف دفعة قوية للالتزام، لا سجن.
- **وضع Focus على macOS (اختياري):** أنشئ اختصارَي Shortcuts باسم **LearnLock Focus On** و**LearnLock Focus Off** (*Set Focus ← Learning On / Off*) لكتم الإشعارات على كل أجهزة Apple أثناء الجلسة.
- **التشغيل عند تسجيل الدخول** يُضبط من Settings ← System، ويعمل في النسخة المثبّتة من التطبيق.

## البيانات

الإعدادات والتقدّم والإجابات المحفوظة والدروس المولّدة تُخزَّن لكل مستخدم في:

| النظام | المكان |
|---|---|
| macOS | `~/Library/Application Support/LearnLock` |
| Windows | `%APPDATA%\LearnLock` |
| Linux | `~/.config/LearnLock` |

**الترقية من الإصدار الأول (نسخة `~/LearnLock` مع LaunchAgent):**

1. شغّل `scripts/remove-legacy-agent.sh` لإيقاف الخدمة القديمة.
2. ثبّت الإصدار الثاني. يُستورد تقدّمك وإعداداتك ورمزك الرئيسي وملفك الشخصي والدروس المحفوظة تلقائياً عند أول تشغيل.

## التطوير

</div>

```bash
npm install
npm run dev          # windowed (no kiosk), opens the dashboard
npm run test-now     # 3-minute test session (not recorded)
npm test             # unit tests (timer, scheduler, roadmap format, runners, AI JSON parsing)
npm run validate     # checks the bundled roadmap
npm run dist         # build installers for the current OS into dist/
```

<div dir="rtl">

متغيرات بيئة مفيدة:

- `LEARNLOCK_DATA=<dir>`: مجلد بيانات منفصل.
- `LEARNLOCK_NOKIOSK=1`: قفل داخل نافذة عادية.
- `LEARNLOCK_FAKE_AI=1`: ردود ذكاء اصطناعي جاهزة دون اتصال بالشبكة.

لإعادة بناء الخطة المدمجة بعد تعديل `curriculum/build.js`، شغّل `node curriculum/build.js && npm run validate`.

## إصدار نسخة جديدة

ادفع وسم إصدار (tag) وستبني GitHub Actions ملفات التثبيت لـ macOS وWindows وLinux وترفقها بـ GitHub Release:

</div>

```bash
npm version 2.0.1          # bumps package.json and creates the tag
git push --follow-tags
```

<div dir="rtl">

ملف سير العمل هو `.github/workflows/release.yml`، و`ci.yml` يشغّل الاختبارات على الأنظمة الثلاثة عند طلبات الدمج (pull requests).

</div>
