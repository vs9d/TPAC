-- The big "book a wash" picture on the customer home screen. Empty values keep the built-in picture and words.
INSERT INTO settings(key, value) VALUES ('home_hero', '{"image_url": "", "title_ar": "", "title_en": "", "subtitle_ar": "", "subtitle_en": ""}')
ON CONFLICT (key) DO NOTHING;
