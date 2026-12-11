-- What the operator asks for: the details of a customer's car, and the documents a captain uploads to be approved.
INSERT INTO settings(key, value) VALUES ('vehicle_fields', '{
  "make":     {"show": true, "required": true},
  "model":    {"show": true, "required": true},
  "year":     {"show": true, "required": false},
  "color":    {"show": true, "required": false},
  "plate":    {"show": true, "required": false},
  "nickname": {"show": true, "required": false}
}') ON CONFLICT (key) DO NOTHING;

INSERT INTO settings(key, value) VALUES ('captain_documents', '{"docs": [
  {"key": "national_id_front", "ar": "الهوية الوطنية الموحدة — الوجه", "en": "National ID — front", "required": true, "selfie": false},
  {"key": "national_id_back",  "ar": "الهوية الوطنية الموحدة — الظهر", "en": "National ID — back", "required": true, "selfie": false},
  {"key": "residence_front",   "ar": "بطاقة السكن — الوجه", "en": "Residence card — front", "required": true, "selfie": false},
  {"key": "residence_back",    "ar": "بطاقة السكن — الظهر", "en": "Residence card — back", "required": true, "selfie": false},
  {"key": "selfie",            "ar": "صورة شخصية قريبة على الوجه", "en": "Close-up photo of your face", "required": true, "selfie": true},
  {"key": "driving_license",   "ar": "إجازة السوق", "en": "Driving licence", "required": false, "selfie": false},
  {"key": "vehicle_registration", "ar": "سنوية السيارة", "en": "Vehicle registration", "required": false, "selfie": false}
]}') ON CONFLICT (key) DO NOTHING;
