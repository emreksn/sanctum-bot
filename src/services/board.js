const { EmbedBuilder, escapeMarkdown } = require('discord.js');
const { EventSource } = require('eventsource');
const { config } = require('../config/env');
const { request } = require('./backend');
let queue = Promise.resolve();
const number = new Intl.NumberFormat('tr-TR');

function embeds(state) {
  const leaders = state.leaderboard.slice(0, 12);
  const ranks = leaders.map((player, index) =>
    `**${index + 1}.** <@${player.id}> · **${number.format(player.points)} puan**${player.status === 'approved' ? '' : ' · Aktif değil'}`
  );
  if (!ranks.length) ranks.push('Henüz sıralamaya giren yarışmacı yok.');
  if (state.leaderboard.length > leaders.length) {
    ranks.push(`… ${number.format(state.leaderboard.length - leaders.length)} yarışmacı daha`);
  }
  const summary = [
    `${number.format(state.quests.length)} görev`,
    `${number.format(state.completions.length)} tamamlama`,
  ];
  if (config.siteUrl) summary.push(`[Web sitesi](${config.siteUrl})`);
  const scoreboard = new EmbedBuilder().setColor(0xbda36f)
    .setAuthor({ name: state.leagueName || 'Sanctum' })
    .setTitle('Canlı liderlik tablosu')
    .setDescription(`${ranks.join('\n')}\n\n${summary.join(' · ')}`)
    .setFooter({ text: 'Son güncelleme' }).setTimestamp();

  const counts = new Map();
  for (const { questId } of state.completions) counts.set(questId, (counts.get(questId) ?? 0) + 1);
  const quests = [];
  let length = 0;
  for (const [index, quest] of state.quests.entries()) {
    const limit = Math.min(quest.totalLimit ?? Infinity,
      quest.rewardMode === 'tiers' && quest.rewardScope === 'shared' ? quest.tiers.length : Infinity);
    const closed = (counts.get(quest.id) ?? 0) >= limit;
    const title = escapeMarkdown(quest.title.tr.replace(/\s+/g, ' ').trim());
    const points = quest.rewardMode === 'fixed' ? number.format(quest.points)
      : quest.tiers.slice(0, 5).map(points => number.format(points)).join('/') + (quest.tiers.length > 5 ? '/…' : '');
    const line = `${index + 1}. ${title} · **${points}p**${closed ? ' · Kapandı' : ''}`;
    if (length + line.length + 1 > 3800) {
      quests.push('… Tam görev listesi için `/hedefler`.');
      break;
    }
    quests.push(line);
    length += line.length + 1;
  }
  const questList = new EmbedBuilder().setColor(0x71644a).setTitle('Görevler')
    .setDescription(quests.join('\n') || 'Bu ligde henüz görev yok.');
  return [scoreboard, questList];
}
function updateBoard(client, target = null) {
  const next = queue.catch(() => {}).then(async () => {
    const old = await request('/internal/board');
    if (!old && !target) return null;
    const channel = target || await client.channels.fetch(old.channelId);
    if (!channel?.isTextBased() || !channel.messages || typeof channel.send !== 'function') throw new Error('Pano kanalı bulunamadı. /tablo ile yeni kanal seç.');
    const state = await request('/internal/state'); const payload = {content:null,embeds:embeds(state),allowedMentions:{parse:[]}};
    let message;
    if (old?.channelId === channel.id) {
      try { message = await channel.messages.edit(old.messageId,payload); }
      catch(error) { if (Number(error.code) !== 10008) throw error; }
    }
    if (!message) {
      message = await channel.send(payload);
      try {
        await message.pin();
        await request('/internal/board',{method:'PUT',body:{channelId:channel.id,messageId:message.id}});
      }
      catch(error) { await message.delete().catch(() => {}); throw error; }
      if(old && old.channelId !== channel.id) {
        const oldChannel = await client.channels.fetch(old.channelId).catch(() => null);
        await oldChannel?.messages?.delete(old.messageId).catch(() => {});
      }
    } else if(target && !message.pinned) await message.pin();
    return message;
  });
  queue = next; return next;
}
function startBoard(client) {
  let stopped = false; let timer; let delay = 1000; let dirty = false; let inFlight = false; let lastRevision = -1;
  const schedule = (ms = 150) => {
    dirty = true;
    if (stopped || timer || inFlight) return;
    timer = setTimeout(async () => {
      timer = null; if (stopped) return; inFlight = true; dirty = false;
      try { await updateBoard(client); delay = 1000; }
      catch(error) { console.warn(`[board] ${error.code || error.message}; yeniden denenecek.`); dirty = true; delay = Math.min(delay*2,60000); }
      finally { inFlight = false; if (dirty && !stopped) schedule(delay); }
    },ms);
  };
  const events = new EventSource(`${config.backendUrl}/api/v1/internal/events`, { fetch:(url,init) => fetch(url,{...init,headers:{...init.headers,Authorization:`Bearer ${config.serviceToken}`}}) });
  events.onopen = () => { lastRevision = -1; schedule(); };
  events.addEventListener('state',event => { const revision = JSON.parse(event.data).revision; if (revision !== lastRevision) { lastRevision = revision; schedule(); } });
  events.onerror = () => console.warn('[board] Canlı bağlantı kesildi; otomatik yeniden bağlanılacak.');
  schedule();
  return () => { stopped = true; clearTimeout(timer); events.close(); };
}
module.exports = { updateBoard, startBoard, embeds };
