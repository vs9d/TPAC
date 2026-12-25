-- The home picture can be several pictures that take turns. The existing one stays first; the rest are in "slides".
UPDATE settings SET value = '{"seconds": 5, "slides": [
  {"image_url": "/img/captain-rider.jpg", "title_ar": "الكابتن يوصلك لبابك", "title_en": "The captain comes to you", "subtitle_ar": "تابعه على الخريطة لحظة بلحظة", "subtitle_en": "Follow them live on the map", "link": "/order"},
  {"image_url": "/img/hero-wash.jpg", "title_ar": "باقات الاشتراك", "title_en": "Wash plans", "subtitle_ar": "اختار باقتك وخلي سيارتك دايماً تلمع", "subtitle_en": "Pick a plan and keep your car shining", "link": "/subscriptions"}
]}'::jsonb || value WHERE key='home_hero';
