-- Staff alerts outside the control panel: Telegram and email (Gmail), each event switched on or off per channel.
INSERT INTO settings(key, value) VALUES ('alerts', '{
  "telegram_enabled": false, "telegram_chats": "",
  "email_enabled": false, "email_to": "",
  "rejects_count": 3, "rejects_window_min": 60,
  "events": {}
}') ON CONFLICT (key) DO NOTHING;
