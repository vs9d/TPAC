-- «وقف الطلب الآن»: the admin can stop on-demand orders (booking ahead keeps working), with a message for customers.
UPDATE settings SET value = '{"instant_enabled": true,
  "instant_off_ar": "الطلب الفوري متوقف حالياً، تكدر تحجز موعد لاحق",
  "instant_off_en": "Orders for right now are paused — you can book a later time"}'::jsonb || value
 WHERE key = 'orders';
