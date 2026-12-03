const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, escapeMarkdown } = require('discord.js');
const { config } = require('../config/env');

const number = new Intl.NumberFormat('tr-TR');
const pageSize = { quests: 8, ranking: 12 };
const categoryLabels = {
  campaign: 'Campaign', level: 'Seviye', atlas: 'Atlas', boss: 'Boss', trial: 'Trial',
  drop: 'Drop', currency: 'Currency', craft: 'Craft', trade: 'Ticaret', gold: 'Gold',
};

function questField(quest, position, completed) {
  const sharedTiers = quest.rewardMode === 'tiers' && quest.rewardScope === 'shared';
  const limit = Math.min(quest.totalLimit ?? Infinity, sharedTiers ? quest.tiers.length : Infinity);
  const rewards = quest.rewardMode === 'fixed'
    ? number.format(quest.points)
    : quest.tiers.slice(0, 5).map(value => number.format(value)).join(' / ') + (quest.tiers.length > 5 ? ' / …' : '');
  const status = completed >= limit ? 'Kapandı'
    : Number.isFinite(limit) ? `${number.format(limit - completed)} ödül kaldı`
    : `${number.format(completed)} tamamlama`;
  const scope = quest.rewardMode === 'tiers' ? (sharedTiers ? 'Ortak sıra' : 'Kişi başına sıra') : '';
  const categories = (quest.tags ?? []).map(tag => categoryLabels[tag]).filter(Boolean);
  return {
    name: `${position}. ${escapeMarkdown(quest.title.tr.replace(/\s+/g, ' ').trim()).slice(0, 230)}`,
    value: [`**${rewards} puan**`, status, scope, ...categories].filter(Boolean).join(' · '),
  };
}

function journalPage(state, completions, view, page) {
  const isQuests = view === 'quests';
  const entries = isQuests ? state.quests : state.leaderboard;
  const size = pageSize[view];
  const pages = Math.max(1, Math.ceil(entries.length / size));
  const start = page * size;
  const items = entries.slice(start, start + size);
  const embed = new EmbedBuilder()
    .setColor(0xbda36f)
    .setAuthor({ name: state.leagueName || 'Sanctum' })
    .setTitle(isQuests ? 'Görev defteri' : 'Liderlik tablosu')
    .setFooter({ text: `Sayfa ${page + 1}/${pages} · ${number.format(entries.length)} ${isQuests ? 'görev' : 'yarışmacı'}` });

  if (isQuests && items.length) {
    embed.setDescription('Görev numarasını `/hedef-tamamla` komutunun `sira` alanına yaz.');
    embed.addFields(items.map((quest, index) => questField(quest, start + index + 1, completions.get(quest.id) ?? 0)));
  } else if (items.length) {
    embed.setDescription(items.map((player, index) =>
      `**${start + index + 1}.** <@${player.id}> · **${number.format(player.points)} puan**${player.status === 'approved' ? '' : ' · Aktif değil'}`
    ).join('\n'));
  } else {
    embed.setDescription(isQuests ? 'Bu ligde henüz görev yok.' : 'Bu ligde henüz yarışmacı yok.');
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('journal:tab:quests:0').setLabel('Görevler')
      .setStyle(isQuests ? ButtonStyle.Primary : ButtonStyle.Secondary).setDisabled(isQuests),
    new ButtonBuilder().setCustomId('journal:tab:ranking:0').setLabel('Sıralama')
      .setStyle(isQuests ? ButtonStyle.Secondary : ButtonStyle.Primary).setDisabled(!isQuests),
  );
  if (pages > 1) {
    row.addComponents(
      new ButtonBuilder().setCustomId(`journal:prev:${view}:${page - 1}`).setLabel('Önceki')
        .setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId(`journal:next:${view}:${page + 1}`).setLabel('Sonraki')
        .setStyle(ButtonStyle.Secondary).setDisabled(page === pages - 1),
    );
  }
  if (config.siteUrl) {
    row.addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Web sitesi').setURL(config.siteUrl));
  }
  return { content: null, embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

async function showJournal(interaction, state) {
  const completions = new Map();
  for (const { questId } of state.completions) {
    completions.set(questId, (completions.get(questId) ?? 0) + 1);
  }
  const message = await interaction.editReply(journalPage(state, completions, 'quests', 0));
  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    filter: button => button.user.id === interaction.user.id && button.customId.startsWith('journal:'),
    time: 120_000,
  });
  collector.on('collect', async button => {
    const target = /^journal:(?:tab|prev|next):(quests|ranking):(\d+)$/.exec(button.customId);
    if (!target) return;
    const [, view, page] = target;
    try {
      await button.update(journalPage(state, completions, view, Number(page)));
    } catch (error) {
      console.warn('[journal] Navigation failed', error.code ?? error.message);
    }
  });
  collector.on('end', () => {
    void interaction.editReply({ components: [] }).catch(() => {});
  });
}

module.exports = { showJournal };
