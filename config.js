/* Настройки за акаунтите (Supabase). Попълва се по SETUP.md.
   Ключът "anon" е публичен по дизайн — сигурността се пази от правилата в базата (supabase/schema.sql).
   Докато полетата са празни, приложението работи само локално, без вход. */
window.RIFAY_CONFIG = {
  supabaseUrl: 'https://bstgdpesqkltbfeuxfnk.supabase.co',
  supabaseAnonKey: 'sb_publishable_VUiJJPRMSUb8xzj6TsmDSQ_efIfwWlY',
  providers: { google: true, facebook: false }, // бутонът се показва само ако е разрешен тук И включен в Supabase
  contactName: 'Чочо Рифай',   // Настройки → Контакт и проблеми
  contactEmail: '',            // имейл на админа — впиши го тук, за да се показва и да получаваш съобщенията
};
