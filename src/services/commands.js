const { SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, ChannelType, EmbedBuilder, MessageFlags } = require('discord.js');
const { request, errorMessage } = require('./backend');
const { updateBoard } = require('./board');
const { boardMessage } = require('./board-message');

const commands = new Map();
const base = (name, description) => new SlashCommandBuilder().setName(name).setDescription(description).setDMPermission(false);
const position = b => b.addIntegerOption(o => o.setName('sira').setDescription('/hedefler listesindeki görev numarası.').setRequired(true).setMinValue(1));
const recipient = b => b.addUserOption(o => o.setName('kisi').setDescription('Varsayılan sensin. Başka bir yarışmacı da seçebilirsin.'));
function add(data, execute) {
  commands.set(data.name, { data, async execute(interaction) {
    const replyOptions = { flags: MessageFlags.Ephemeral };
    try {
      await interaction.deferReply(replyOptions);
    } catch (error) {
      const code = error.code ?? error.cause?.code;
      if (code !== 'EAI_AGAIN' || Date.now() - interaction.createdTimestamp >= 2500) throw error;
      await interaction.deferReply(replyOptions);
    }
    try { await execute(interaction); }
    catch (error) {
      const code = error.code ?? error.message;
      console.warn(`[commands] ${data.name}: ${code} (HTTP ${error.status ?? '—'})`);
      const title = code === 'unauthorized' ? 'Botun lig erişimi reddedildi' : 'Komut tamamlanamadı';
      const embed = new EmbedBuilder().setColor(0x9d5656).setTitle(title).setDescription(errorMessage(error));
      await interaction.editReply({ content: null, embeds: [embed], components: [], allowedMentions: { parse: [] } });
    }
  } });
}
async function state(i) { return request('/state', { interaction: i }); }
function selected(s, i) {
  const q = s.quests[i.options.getInteger('sira', true) - 1];
  if (!q) { const error = new Error('quest_not_found'); error.code = 'quest_not_found'; throw error; }
  return q;
}
async function adminState(i) {
  const s = await state(i);
  if (!s.me.isAdmin) { const error = new Error('admin_required'); error.code = 'admin_required'; throw error; }
  return s;
}
add(base('katıl', 'Lig yarışmacısı olmak için onay isteği gönderir.'), async i => {
  const response = await request('/participation', { interaction: i, method: 'POST' });
  await i.editReply(response.result.status === 'approved' ? 'Zaten onaylı bir yarışmacısın.' : 'Yarışmacı başvurun alındı. Bir Sanctum yöneticisi web sitesinden onaylayacak.');
});
add(base('hedefler', 'Görevleri, ödülleri ve liderlik tablosunu gösterir.'), async i => {
  await i.editReply(boardMessage(await state(i)));
});
add(recipient(position(base('hedef-tamamla', 'Kendin veya başka bir onaylı yarışmacı için görev tamamlar.'))), async i => {
  const s = await state(i); const q = selected(s,i); const user = i.options.getUser('kisi') || i.user;
  const response = await request(`/quests/${q.id}/completions`, { interaction: i, method: 'POST', body: { recipientId: user.id } });
  await i.editReply({ content: `<@${user.id}> **${q.title.tr}** görevini tamamladı: **+${response.result.points} puan**.`, allowedMentions: { parse: [] } });
});
add(recipient(position(base('hedef-geri-al', 'Seçilen yarışmacının bir tamamlamasını geri alır.'))), async i => {
  const s = await state(i); const q = selected(s,i); const user = i.options.getUser('kisi') || i.user;
  const rows = s.completions.filter(c => c.questId === q.id && c.userId === user.id).reverse();
  if (!rows.length) { await i.editReply('Bu yarışmacının bu görev için tamamlaması yok.'); return; }
  if (rows.length === 1) {
    await request(`/completions/${rows[0].id}`, { interaction: i, method: 'DELETE' });
    await i.editReply('Tamamlama geri alındı. Sonraki ödüller ve puanlar yeniden hesaplandı.'); return;
  }
  let page = 0;
  const { ButtonBuilder, ButtonStyle } = require('discord.js');
  const render = () => ({ content: `**${q.title.tr}** — <@${user.id}> için geri alınacak tamamlamayı seç. Sayfa ${page+1}/${Math.ceil(rows.length/25)}.`, allowedMentions: { parse: [] }, components: [
    new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('undo-select').setPlaceholder('Tamamlamayı seç').addOptions(rows.slice(page*25,page*25+25).map(c => ({ label: `#${c.id} · ${c.points} puan · ${new Date(c.createdAt).toLocaleString('tr-TR')}`.slice(0,100), value: String(c.id) })))),
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('undo-prev').setLabel('Önceki').setStyle(ButtonStyle.Secondary).setDisabled(page === 0), new ButtonBuilder().setCustomId('undo-next').setLabel('Sonraki').setStyle(ButtonStyle.Secondary).setDisabled((page+1)*25 >= rows.length)),
  ] });
  const message = await i.editReply(render());
  const collector = message.createMessageComponentCollector({ filter: selection => selection.user.id === i.user.id, time: 120_000 });
  collector.on('collect', async selection => {
    try {
      if (selection.customId !== 'undo-select') { page += selection.customId === 'undo-next' ? 1 : -1; await selection.update(render()); return; }
      await selection.deferUpdate();
      await request(`/completions/${selection.values[0]}`, { interaction: i, method: 'DELETE', key: selection.id });
      collector.stop('done'); await i.editReply({ content: 'Tamamlama geri alındı. Sonraki ödüller yeniden hesaplandı.', components: [] });
    } catch (error) { await i.editReply({ content: errorMessage(error), components: [] }); collector.stop('error'); }
  });
  collector.on('end', (_, reason) => { if (reason === 'time') void i.editReply({ content: 'Seçim süresi doldu. /hedef-geri-al komutunu yeniden çalıştır.', components: [] }).catch(() => {}); });
});
add(base('hedef-ekle', 'Yeni görev ekler. Ayrıntılı ödül ayarları web sitesindedir.')
  .addStringOption(o => o.setName('ad').setDescription('Görev başlığı.').setRequired(true).setMaxLength(120))
  .addIntegerOption(o => o.setName('puan').setDescription('Sabit puan veya ödül listesinin başlangıç puanı.').setRequired(true).setMinValue(1).setMaxValue(1000000))
  .addStringOption(o => o.setName('puanlar').setDescription('İsteğe bağlı azalan ortak ödüller: 5,3,1.'))
  .addStringOption(o => o.setName('ad_en').setDescription('İngilizce başlık.').setMaxLength(120)), async i => {
  await adminState(i); const title = i.options.getString('ad',true).trim(); const tierText = i.options.getString('puanlar');
  const quest = { title: { en: i.options.getString('ad_en')?.trim() || title, tr: title }, description: { en:'',tr:'' }, rewardMode: tierText ? 'tiers' : 'fixed', points: i.options.getInteger('puan',true), tiers: tierText ? tierText.split(',').map(v => Number(v.trim())) : [], rewardScope: 'shared', perPlayerLimit:1, totalLimit:null };
  await request('/admin/quests', { interaction:i, method:'POST',body:quest });
  await i.editReply(`Görev eklendi: **${title}**. Açıklama, tekrar ve sınır ayarlarını web sitesinden düzenleyebilirsin.`);
});
add(position(base('hedef-duzenle', 'Bir görevin başlığını veya ödüllerini düzenler.'))
  .addStringOption(o => o.setName('alan').setDescription('Düzenlenecek alan.').setRequired(true).addChoices({name:'name',value:'name'},{name:'point',value:'point'},{name:'rewards',value:'rewards'}))
  .addStringOption(o => o.setName('yeni_ad').setDescription('Yeni Türkçe başlık.').setMaxLength(120))
  .addIntegerOption(o => o.setName('yeni_puan').setDescription('Sabit ödüllü görev için yeni puan.').setMinValue(1).setMaxValue(1000000))
  .addStringOption(o => o.setName('yeni_puanlar').setDescription('Yeni azalan ödül listesi: 5,3,1.')),
  async i => {
    const s = await adminState(i); const q = selected(s,i); const {id,version,createdAt,...quest} = q;
    const field = i.options.getString('alan',true);
    if (field === 'name') { quest.title.tr = i.options.getString('yeni_ad')?.trim() || ''; }
    else if (field === 'point') { if (quest.rewardMode !== 'fixed') { await i.editReply('Azalan ödüllü görevlerde rewards ve yeni_puanlar kullan.'); return; } quest.points = i.options.getInteger('yeni_puan'); }
    else { quest.rewardMode = 'tiers'; quest.tiers = (i.options.getString('yeni_puanlar') || '').split(',').map(v => Number(v.trim())); }
    const preview = await request(`/admin/quests/${id}/preview`, { interaction:i,method:'POST',body:{quest} });
    await confirmEdit(i, preview, () => request(`/admin/quests/${id}`, { interaction:i,method:'PUT',body:{quest,revision:preview.revision} }), 'Görev güncellendi.');
  });
async function confirmEdit(i, preview, apply, success) {
  const { ButtonBuilder, ButtonStyle } = require('discord.js');
  const text = preview.scoreChanges.map(c => `<@${c.userId}>: ${c.before} → ${c.after} puan`).join('\n') || 'Mevcut puanlar değişmeyecek.';
  const message = await i.editReply({ content: `**Değişiklik önizlemesi**\n${text.slice(0,1600)}\nDevam etmek için onayla.`, allowedMentions:{parse:[]}, components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('confirm-edit').setLabel('Onayla').setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId('cancel-edit').setLabel('Vazgeç').setStyle(ButtonStyle.Secondary))] });
  let selection;
  try { selection = await message.awaitMessageComponent({ filter:s => s.user.id === i.user.id, time:60000 }); }
  catch { await i.editReply({content:'Onay süresi doldu. İşlem yapılmadı.',components:[]}); return; }
  await selection.deferUpdate();
  if (selection.customId !== 'confirm-edit') { await i.editReply({content:'İşlem iptal edildi.',components:[]}); return; }
  await apply(); await i.editReply({content:success,components:[]});
}
add(position(base('hedef-sil', 'Bir görevi ve bu görevden kazanılan puanları siler.')), async i => {
  const s = await adminState(i); const q = selected(s,i);
  const preview = await request(`/admin/quests/${q.id}/preview`, {interaction:i,method:'POST',body:{quest:null}});
  await confirmEdit(i,preview,() => request(`/admin/quests/${q.id}`,{interaction:i,method:'DELETE',body:{revision:preview.revision}}),'Görev ve ilgili puanlar silindi.');
});
for (const name of ['tablo', 'hedef-skor']) {
  add(base(name, 'Canlı lig tablosunu kanala sabitler veya taşır.')
    .addChannelOption(o => o.setName('kanal').setDescription('Tablonun sabitleneceği kanal.').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)), async i => {
    await adminState(i);
    const channel = i.options.getChannel('kanal') || i.channel;
    await updateBoard(i.client, channel);
    await i.deleteReply().catch(error => console.warn('[tablo] Could not clear deferred reply', error.code ?? error.message));
  });
}
module.exports = commands;
