const { config } = require('../config/env');

class BackendError extends Error {
  constructor(code, status = 503) { super(code); this.code = code; this.status = status; }
}
const messages = {
  unauthorized: 'Discord botunun servis anahtarı lig sunucusunda doğrulanamadı. Lig yöneticisine haber ver.',
  backend_unavailable: 'Lig sunucusuna bağlanılamadı. Son durumu web sitesinden kontrol edebilirsin.',
  discord_unavailable: 'Lig sunucusu Discord üyeliğini doğrulayamadı. Biraz sonra yeniden dene.',
  approval_required: 'Görev tamamlamak için önce web sitesinden yarışmacı onayı almalısın.',
  recipient_not_approved: 'Seçilen kişi onaylı bir yarışmacı değil.',
  admin_required: 'Bu işlem Sanctum uygulama yöneticisi erişimi gerektirir.',
  guild_required: 'Bu bot yalnızca yapılandırılmış Sanctum sunucusunda kullanılabilir.',
  limit_below_completions: 'Bu görev için tamamlama sınırına ulaşıldı.',
  tiers_below_completions: 'Bu görevde uygun ödül sırası kalmadı.',
  stale_preview: 'Sonuçlar değişti. Güncel listeyle işlemi yeniden dene.',
  quest_not_found: 'Bu görev artık yok. /hedefler ile güncel görevleri görebilirsin.',
  completion_not_found: 'Bu tamamlama zaten geri alınmış.',
  invalid_input: 'Alanları kontrol et. Puanlar pozitif olmalı ve ödül listesi artmamalı.',
  rate_limited: 'Çok fazla istek. Bir dakika sonra tekrar dene.',
};
function errorMessage(error) { return messages[error.code] || 'Komutun sonucu alınamadı. Son durumu web sitesinden kontrol edebilirsin.'; }
async function request(path, { interaction, method = 'GET', body, key, signal } = {}) {
  const headers = { Authorization: `Bearer ${config.serviceToken}` };
  if (interaction) {
    headers['X-Discord-Actor'] = interaction.user.id;
    headers['X-Discord-Name'] = encodeURIComponent(interaction.user.globalName || interaction.user.username);
    headers['X-Discord-Guild'] = interaction.guildId || '';
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['Idempotency-Key'] = key || interaction?.id || require('node:crypto').randomUUID();
  const call = () => fetch(`${config.backendUrl}/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: signal || AbortSignal.timeout(15_000) });
  let response;
  try { try { response = await call(); } catch { response = await call(); } }
  catch { throw new BackendError('backend_unavailable'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new BackendError(data.error || 'backend_unavailable', response.status);
  return data;
}
module.exports = { request, BackendError, errorMessage };
