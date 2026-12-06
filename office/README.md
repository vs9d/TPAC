# مكتب TPAC

- `00-company-brain.md`: عقل الشركة. كل الأدوار بترجعله.
- `roles/`: تعليمات الأدوار العشرة، كل دور بملف.
- `app/roles.json`: اللي بيظهر على بطاقة كل دور (الاسم، الشغلة، شو بيحتاج، الممنوعات، روابط لوحة التحكم).
- `app/template.html`: شكل المكتب الـ3D.
- `app/index.html`: الصفحة الجاهزة. ما بتنعدل باليد، بتنبنى بالأمر:

```
node office/app/build.mjs
```

الصفحة منشورة كـartifact خاص: https://claude.ai/artifact/Fd8wNyD51NMxeZ2sU7DFga
