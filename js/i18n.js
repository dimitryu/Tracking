const en = {
  countries: 'Countries', add_country: 'Add country (e.g. Italy)', country: 'Country', trip_created: 'Trip created',
  you_are_guide: 'You are the guide of this trip', remove: 'Remove', share: 'Share',
  app_name: 'Trips', sign_in_google: 'Sign in with Google', sign_out: 'Sign out',
  my_trips: 'My trips', new_trip: 'New trip', trip_name: 'Trip name',
  join_with_code: 'Join with invite code', code: 'Invite code', join: 'Join',
  invite_used: 'This invite was already used', invite_expired: 'This invite has expired',
  invite_missing: 'Invite not found', create_invite: 'Invite someone', share_whatsapp: 'Send on WhatsApp',
  copy_link: 'Copy link', invite_text: 'Join my trip "%s" in the Trips app: %s',
  save: 'Save', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', add: 'Add', back: 'Back',
  route: 'Route', restaurants: 'Restaurants', attractions: 'Attractions', hotels: 'Hotels',
  contacts: 'Contacts', members: 'Members', guide: 'Guide', traveler: 'Traveler',
  make_guide: 'Make guide', make_traveler: 'Make traveler', last_guide: 'A trip must keep at least one guide',
  stop_name: 'Place name', address: 'Address', lat: 'Latitude', lon: 'Longitude', phone: 'Phone', notes: 'Notes',
  navigate: 'Navigate', call: 'Call', settings: 'Settings', language: 'Language',
  ai_provider: 'AI provider', ai_key: 'AI API key (stored on this device only)', test_key: 'Test',
  explain: 'Explain with AI', briefing: 'Voice briefing', no_voice: 'No voice for this language on this device',
  empty: 'Nothing here yet', offline: 'Offline - showing saved data', loading: 'Loading...', error: 'Something went wrong',
  readonly: 'View only', add_stop: 'Add stop', move_up: 'Up', move_down: 'Down',
  geocode_fail: 'Address not found - saved without a map point', signed_in_as: 'Signed in as',
  ai_need_key: 'Add an AI key in Settings first', ask_ai: 'Ask AI', ai_prompt: 'Ask about this trip or place',
  name: 'Name', joined: 'Joined the trip', no_trips: 'You have no trips yet', day_brief: 'Trip briefing',
  stop_n: 'Stop', close: 'Close', ok: 'OK'
};
const he = {
  countries: 'מדינות', add_country: 'הוסף מדינה (למשל איטליה)', country: 'מדינה', trip_created: 'הטיול נוצר',
  you_are_guide: 'אתה המדריך של הטיול הזה', remove: 'הסר', share: 'שתף',
  app_name: 'טיולים', sign_in_google: 'כניסה עם Google', sign_out: 'יציאה',
  my_trips: 'הטיולים שלי', new_trip: 'טיול חדש', trip_name: 'שם הטיול',
  join_with_code: 'הצטרפות עם קוד הזמנה', code: 'קוד הזמנה', join: 'הצטרף',
  invite_used: 'ההזמנה כבר נוצלה', invite_expired: 'תוקף ההזמנה פג',
  invite_missing: 'ההזמנה לא נמצאה', create_invite: 'הזמן משתתף', share_whatsapp: 'שלח בוואטסאפ',
  copy_link: 'העתק קישור', invite_text: 'הצטרפו לטיול "%s" באפליקציית טיולים: %s',
  save: 'שמור', cancel: 'ביטול', delete: 'מחק', edit: 'ערוך', add: 'הוסף', back: 'חזרה',
  route: 'מסלול', restaurants: 'מסעדות', attractions: 'אטרקציות', hotels: 'מלונות',
  contacts: 'אנשי קשר', members: 'משתתפים', guide: 'מדריך', traveler: 'מטייל',
  make_guide: 'הפוך למדריך', make_traveler: 'הפוך למטייל', last_guide: 'חייב להישאר לפחות מדריך אחד בטיול',
  stop_name: 'שם המקום', address: 'כתובת', lat: 'קו רוחב', lon: 'קו אורך', phone: 'טלפון', notes: 'הערות',
  navigate: 'נווט', call: 'התקשר', settings: 'הגדרות', language: 'שפה',
  ai_provider: 'ספק AI', ai_key: 'מפתח API של AI (נשמר במכשיר הזה בלבד)', test_key: 'בדיקה',
  explain: 'הסבר עם AI', briefing: 'תדריך קולי', no_voice: 'אין קול לשפה הזו במכשיר',
  empty: 'אין כאן עדיין כלום', offline: 'אין חיבור - מוצגים נתונים שמורים', loading: 'טוען...', error: 'משהו השתבש',
  readonly: 'צפייה בלבד', add_stop: 'הוסף תחנה', move_up: 'למעלה', move_down: 'למטה',
  geocode_fail: 'הכתובת לא נמצאה - נשמר בלי נקודה במפה', signed_in_as: 'מחובר בתור',
  ai_need_key: 'קודם הוסף מפתח AI בהגדרות', ask_ai: 'שאל AI', ai_prompt: 'שאל על הטיול או המקום',
  name: 'שם', joined: 'הצטרפת לטיול', no_trips: 'אין לך עדיין טיולים', day_brief: 'תדריך הטיול',
  stop_n: 'תחנה', close: 'סגור', ok: 'אישור'
};
const ru = {
  countries: 'Страны', add_country: 'Добавить страну (например Италия)', country: 'Страна', trip_created: 'Поездка создана',
  you_are_guide: 'Вы гид этой поездки', remove: 'Убрать', share: 'Поделиться',
  app_name: 'Поездки', sign_in_google: 'Войти через Google', sign_out: 'Выйти',
  my_trips: 'Мои поездки', new_trip: 'Новая поездка', trip_name: 'Название поездки',
  join_with_code: 'Присоединиться по коду', code: 'Код приглашения', join: 'Присоединиться',
  invite_used: 'Приглашение уже использовано', invite_expired: 'Срок приглашения истёк',
  invite_missing: 'Приглашение не найдено', create_invite: 'Пригласить', share_whatsapp: 'Отправить в WhatsApp',
  copy_link: 'Копировать ссылку', invite_text: 'Присоединяйтесь к поездке "%s" в приложении Поездки: %s',
  save: 'Сохранить', cancel: 'Отмена', delete: 'Удалить', edit: 'Изменить', add: 'Добавить', back: 'Назад',
  route: 'Маршрут', restaurants: 'Рестораны', attractions: 'Достопримечательности', hotels: 'Отели',
  contacts: 'Контакты', members: 'Участники', guide: 'Гид', traveler: 'Турист',
  make_guide: 'Сделать гидом', make_traveler: 'Сделать туристом', last_guide: 'В поездке должен остаться хотя бы один гид',
  stop_name: 'Название места', address: 'Адрес', lat: 'Широта', lon: 'Долгота', phone: 'Телефон', notes: 'Заметки',
  navigate: 'Маршрут', call: 'Позвонить', settings: 'Настройки', language: 'Язык',
  ai_provider: 'Провайдер ИИ', ai_key: 'API-ключ ИИ (хранится только на этом устройстве)', test_key: 'Проверить',
  explain: 'Объяснить с ИИ', briefing: 'Голосовой брифинг', no_voice: 'На этом устройстве нет голоса для этого языка',
  empty: 'Пока ничего нет', offline: 'Нет сети - показаны сохранённые данные', loading: 'Загрузка...', error: 'Что-то пошло не так',
  readonly: 'Только просмотр', add_stop: 'Добавить остановку', move_up: 'Вверх', move_down: 'Вниз',
  geocode_fail: 'Адрес не найден - сохранено без точки на карте', signed_in_as: 'Вы вошли как',
  ai_need_key: 'Сначала добавьте ключ ИИ в настройках', ask_ai: 'Спросить ИИ', ai_prompt: 'Спросите о поездке или месте',
  name: 'Имя', joined: 'Вы присоединились к поездке', no_trips: 'У вас пока нет поездок', day_brief: 'Брифинг поездки',
  stop_n: 'Остановка', close: 'Закрыть', ok: 'ОК'
};

const dict = { en, he, ru };
export function t(lang, key) {
  return (dict[lang] && dict[lang][key]) || en[key] || key;
}
t.dict = dict;
export const dirFor = (lang) => (lang === 'he' ? 'rtl' : 'ltr');
export const ttsLang = (lang) => ({ he: 'he-IL', ru: 'ru-RU', en: 'en-US' }[lang] || 'en-US');
export const LANGS = [['he', 'עברית'], ['ru', 'Русский'], ['en', 'English']];
