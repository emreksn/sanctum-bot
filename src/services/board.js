const { EventSource } = require('eventsource');
const { config } = require('../config/env');
const { request } = require('./backend');
const { boardMessage } = require('./board-message');
let queue = Promise.resolve();

function updateBoard(client, target = null) {
  const next = queue.catch(() => {}).then(async () => {
    const old = await request('/internal/board');
    if (!old && !target) return null;
    const channel = target || await client.channels.fetch(old.channelId);
    if (!channel?.isTextBased() || !channel.messages || typeof channel.send !== 'function') throw new Error('Pano kanalı bulunamadı. /tablo ile yeni kanal seç.');
    const state = await request('/internal/state');
    let message;
    if (old?.channelId === channel.id) {
      try { message = await channel.messages.edit(old.messageId, boardMessage(state)); }
      catch(error) { if (Number(error.code) !== 10008) throw error; }
    }
    if (!message) {
      message = await channel.send(boardMessage(state));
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
module.exports = { updateBoard, startBoard };
