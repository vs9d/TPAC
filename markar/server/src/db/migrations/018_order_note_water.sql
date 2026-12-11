-- A note the business writes for customers, shown in the order summary before they confirm (control panel: System settings).
INSERT INTO settings(key, value) VALUES ('order_note', '{
  "enabled": true,
  "text_ar": "كلشي من عدنا، نحتاج منك بس ماي 💧",
  "text_en": "We bring everything — we only need water from you 💧"
}') ON CONFLICT (key) DO NOTHING;

-- "Do I need to provide water?": the captain brings everything except the water.
UPDATE faqs SET a_ar = 'كلشي لدينا. فقط نحتاج منك المياه.',
                a_en = 'We bring everything. We only need water from you.'
 WHERE q_ar = 'هل أحتاج إلى توفير الماء أو الكهرباء؟' AND a_ar = 'لا. الكابتن يصل بمعداته الكاملة بما فيها الماء والمواد.';
