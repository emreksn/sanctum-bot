const { EmbedBuilder } = require('discord.js');
const { EventSource } = require('eventsource');
const { config } = require('../config/env');
const { request } = require('./backend');
let queue = Promise.resolve();
function embeds(state) {
  const lines = ['**Görevler**', ...state.quests.map((q,n) => {
    const count = state.completions.filter(c => c.questId === q.id).length;
    const remaining = Math.min(q.totalLimit ?? Infinity,q.rewardMode === 'tiers' && q.rewardScope === 'shared' ? q.tiers.length : Infinity)-count;
    return `${n+1}. ${remaining <= 0 ? '✅' : '◇'} ${q.title.tr} — **${q.rewardMode === 'fixed' ? q.points : q.tiers.join('/')}p** · ${count} tamamlama`;
  }), '', '**Liderlik Tablosu**',...state.leaderboard.map((p,n) => `${n+1}. <@${p.id}> — **${p.points} puan**${p.status === 'approved' ? '' : ' (aktif değil)'}`)];
  if (!state.quests.length) lines.splice(1,0,'Yeni sezon görevleri henüz eklenmedi.');
  const parts = []; let part = ''; let used = 0;
  for (const line of lines) {
    if (used + line.length > 5300) { part += '\n… Tam liste web sitesinde.'; break; }
    if (part.length + line.length > 3800) { parts.push(part); part = ''; }
    part += `${part ? '\n' : ''}${line}`; used += line.length + 1;
  }
  if (part) parts.push(part);
  return parts.map((description,n) => {
    const e = new EmbedBuilder().setColor(0xbda36f).setDescription(description);
    if (!n) { e.setTitle('Sanctum Lig Defteri').setFooter({text:'Web sitesi ve Discord ile birlikte güncellenir'}).setTimestamp(); if(config.siteUrl) e.setURL(config.siteUrl); }
    return e;
  });
}
function updateBoard(client, target = null) {
  const next = queue.catch(() => {}).then(async () => {
    const old = await request('/internal/board');
    if (!old && !target) return null;
    const channel = target || await client.channels.fetch(old.channelId);
    if (!channel?.isTextBased() || !channel.messages || typeof channel.send !== 'function') throw new Error('Pano kanalı bulunamadı. /hedef-skor ile yeni kanal seç.');
    const state = await request('/internal/state'); const payload = {content:null,embeds:embeds(state),allowedMentions:{parse:[]}};
    let message;
    if (old?.channelId === channel.id) {
      try { message = await channel.messages.edit(old.messageId,payload); }
      catch(error) { if (Number(error.code) !== 10008) throw error; }
    }
    if (!message) {
      message = await channel.send(payload);
      if(target) {
        try { await message.pin(); }
        catch(error) { await message.delete().catch(() => {}); throw error; }
      }
      try { await request('/internal/board',{method:'PUT',body:{channelId:channel.id,messageId:message.id}}); }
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
