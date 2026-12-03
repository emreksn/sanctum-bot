const { EmbedBuilder, escapeMarkdown } = require('discord.js');
const { config } = require('../config/env');

const number = new Intl.NumberFormat('tr-TR');
const inline = text => text.replace(/\s+/g, ' ').trim();

function boardMessage(state) {
  const claims = new Map();
  for (const { questId, userId } of state.completions) {
    let questClaims = claims.get(questId);
    if (!questClaims) {
      questClaims = { total: 0, players: new Map() };
      claims.set(questId, questClaims);
    }
    questClaims.total++;
    questClaims.players.set(userId, (questClaims.players.get(userId) ?? 0) + 1);
  }

  const names = new Map(state.leaderboard.map(player => [player.id, player.name]));
  const ranking = {
    title: 'Sıralama', color: 0xbda36f, empty: 'Henüz yarışmacı yok.',
    rows: state.leaderboard.map((player, index) => {
      const score = `${number.format(player.points)} puan${player.status === 'approved' ? '' : ' · Aktif değil'}`;
      return {
        text: `**${index + 1}.** <@${player.id}> · **${score}**`,
        full: `${index + 1}. ${inline(player.name || player.id)} · ${score}`,
        mentions: [],
      };
    }),
  };
  const finished = { title: '🟢 Biten görevler', color: 0x5ba782, empty: 'Henüz kapanan görev yok.', rows: [] };
  const open = { title: '🟡 Açık görevler', color: 0xc9a45a, empty: 'Açık görev yok.', rows: [] };

  for (const [index, quest] of state.quests.entries()) {
    const progress = claims.get(quest.id);
    const sharedTiers = quest.rewardMode === 'tiers' && quest.rewardScope === 'shared';
    const limit = Math.min(quest.totalLimit ?? Infinity, sharedTiers ? quest.tiers.length : Infinity);
    const closed = (progress?.total ?? 0) >= limit;
    const title = inline(quest.title.tr);
    const points = quest.rewardMode === 'fixed' ? number.format(quest.points)
      : quest.tiers.slice(0, 5).map(points => number.format(points)).join('/') + (quest.tiers.length > 5 ? '/…' : '');
    const players = [...(progress?.players ?? [])];
    const count = n => n > 1 ? ` ×${n}` : '';
    const mentions = players.map(([id, n]) => `<@${id}>${count(n)}`);
    const playersText = players.map(([id, n]) => `${inline(names.get(id) || id)}${count(n)}`).join(', ');
    const group = closed ? finished : open;
    group.rows.push({
      text: `\`${index + 1}\` ${escapeMarkdown(title)} · **${points}p**`,
      full: `${index + 1}. ${title} · ${points}p${playersText ? ` · ${playersText}` : ''}`,
      mentions,
    });
  }

  const sections = [ranking, finished, open];
  const league = state.leagueName || 'Sanctum';
  const summary = `${number.format(state.quests.length)} görev · ${number.format(state.completions.length)} tamamlama`
    + (config.siteUrl ? ` · [Web sitesi](${config.siteUrl})` : '');
  const header = new EmbedBuilder().setColor(0xbda36f).setAuthor({ name: league }).setTitle('Canlı lig tablosu')
    .setDescription(summary).setFooter({ text: 'Son güncelleme' }).setTimestamp();

  // Leave room for the repeated section titles and the overflow note in Discord's 6000-character limit.
  let room = Math.max(0, 5700 - league.length - summary.length);
  const baseLength = sections.reduce((total, section) =>
    total + section.rows.reduce((length, row) => length + row.text.length + 1, 0), 0);
  let mentionRoom = Math.max(0, room - baseLength);
  const embeds = [header];
  let overflow = false;

  for (const section of sections) {
    function add(description) {
      embeds.push(new EmbedBuilder().setColor(section.color).setTitle(section.title).setDescription(description));
    }
    let part = '';
    for (const row of section.rows) {
      if (room < row.text.length + 1) { overflow = true; break; }
      let line = row.text;
      for (const [index, tag] of row.mentions.entries()) {
        const next = (index === 0 ? ' · ' : ' ') + tag;
        if (next.length > mentionRoom || line.length + next.length > 3800) { overflow = true; break; }
        line += next;
        mentionRoom -= next.length;
      }
      if (part.length + line.length + 1 > 3900) { add(part); part = ''; }
      part += part ? `\n${line}` : line;
      room -= line.length + 1;
    }
    if (part) add(part);
    else add(section.rows.length ? 'Tam liste ekte.' : section.empty);
  }

  const files = [];
  if (overflow) {
    header.setDescription(`${summary}\nTam liste mesaj ekinde.`);
    const report = [league, ...sections.map(section =>
      `${section.title}\n${section.rows.map(row => row.full).join('\n') || section.empty}`)].join('\n\n');
    files.push({ attachment: Buffer.from(report), name: 'sanctum-tablo.txt' });
  }
  return { content: null, embeds, components: [], attachments: [], files, allowedMentions: { parse: [] } };
}

module.exports = { boardMessage };
