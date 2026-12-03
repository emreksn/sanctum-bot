const { test } = require('node:test');
const assert = require('node:assert/strict');

Object.assign(process.env, {
  DISCORD_TOKEN: 'test', DISCORD_CLIENT_ID: '111111111111111111',
  SERVICE_TOKEN: 't'.repeat(32), BACKEND_URL: 'http://backend.test', SITE_URL: 'https://sanctum.test',
});
const { loadCommands } = require('../src/handlers/command-handler');
const { updateBoard } = require('../src/services/board');
const { boardMessage } = require('../src/services/board-message');

test('/tablo pins one board, updates in place and repins a deleted board on the next update', async t => {
  const snapshot = { me: { isAdmin: true }, quests: [], completions: [], leaderboard: [] };
  let stored = null;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/state')) return Response.json(snapshot);
    assert.ok(url.endsWith('/internal/board'));
    if (options.method === 'PUT') stored = JSON.parse(options.body);
    return Response.json(stored);
  });
  let sends = 0;
  let pins = 0;
  let edits = 0;
  let cleared = 0;
  let message;
  let payload;
  const channel = {
    id: '333333333333333333',
    isTextBased: () => true,
    messages: {
      async edit(id, reply) {
        if (!message || id !== message.id) throw Object.assign(new Error('Unknown message'), { code: 10008 });
        edits++;
        payload = reply;
        return message;
      },
    },
    async send(reply) {
      sends++;
      payload = reply;
      message = {
        id: String(sends), url: `https://discord.test/messages/${sends}`, pinned: false,
        async pin() { pins++; this.pinned = true; },
        async delete() { message = undefined; },
      };
      return message;
    },
  };
  const client = { channels: { fetch: async () => channel } };
  const commands = loadCommands();
  assert.ok(commands.has('hedef-skor'));
  const interaction = {
    user: { id: '222222222222222222', username: 'Exile' },
    guildId: '999999999999999999', client, channel, options: { getChannel: () => null },
    async deferReply() {},
    async editReply() { assert.fail('A successful board update must not send a confirmation'); },
    async deleteReply() { cleared++; },
  };

  await commands.get('tablo').execute(interaction);
  assert.deepEqual([sends, edits, pins, stored.messageId], [1, 0, 1, '1']);
  assert.match(payload.embeds[0].toJSON().description, /\[Web sitesi\]\(https:\/\/sanctum\.test\)/);
  assert.deepEqual(payload.allowedMentions.parse, []);

  snapshot.leaderboard.push({ id: interaction.user.id, points: 6, status: 'approved' });
  await Promise.all([commands.get('tablo').execute(interaction), updateBoard(client)]);
  assert.deepEqual([sends, edits, pins, stored.messageId], [1, 2, 1, '1']);
  assert.match(payload.embeds[0].toJSON().fields[0].value, /\*\*6 puan\*\*/);
  assert.equal(cleared, 2);

  message = undefined;
  await updateBoard(client);
  assert.deepEqual([sends, edits, pins, stored.messageId], [2, 2, 2, '2']);
});

test('quest numbers stay in order with inline status colors and completer mentions', () => {
  const first = '222222222222222222';
  const second = '333333333333333333';
  const quests = Array.from({ length: 61 }, (_, index) => ({
    id: String(index), title: { tr: `Görev ${index + 1}` }, rewardMode: 'fixed', points: 5,
    totalLimit: index === 1 ? 1 : null,
  }));
  const payload = boardMessage({
    quests, leaderboard: [],
    completions: [{ questId: '1', userId: first }, { questId: '60', userId: second }, { questId: '60', userId: second }],
  });
  assert.equal(payload.embeds.length, 1);
  const card = payload.embeds[0].toJSON();
  assert.deepEqual(card.fields.map(field => field.name), ['Sıralama']);
  const lines = card.description.split('**Görevler**\n')[1].split('\n');
  assert.equal(lines.length, 61);
  assert.deepEqual(lines.slice(0, 3), [
    '🟡 1. **Görev 1** · 5p',
    `🟢 2. **Görev 2** · 5p · <@${first}>`,
    '🟡 3. **Görev 3** · 5p',
  ]);
  assert.equal(lines.at(-1), `🟡 61. **Görev 61** · 5p · <@${second}> ×2`);
  assert.deepEqual(payload.allowedMentions.parse, []);
  assert.deepEqual(payload.components, []);
  assert.deepEqual(payload.files, []);
});

test('a large league retains a complete report in the same message within Discord embed limits', () => {
  const quests = Array.from({ length: 61 }, (_, index) => ({
    id: String(index), title: { tr: `Uzun görev ${index + 1} ` + 'z'.repeat(100) }, rewardMode: 'tiers',
    rewardScope: 'shared', tiers: Array(100).fill(1_000_000),
  }));
  const player = { id: '222222222222222222', name: 'Ece', points: 1_000_000, status: 'approved' };
  const payload = boardMessage({ quests, leaderboard: [player], completions: [{ questId: '60', userId: player.id }] });
  const cards = payload.embeds.map(embed => embed.toJSON());
  assert.match(cards[0].description, /Tam liste mesaj ekinde/);
  assert.equal(payload.files.length, 1);
  assert.match(payload.files[0].attachment.toString(), /61\. Uzun görev 61.*Ece/);
  assert.equal(cards.length, 1);
  assert.ok(cards[0].description.length <= 4096);
  assert.ok(cards[0].fields.every(field => field.value.length <= 1024));
  assert.ok(cards.reduce((sum, card) =>
    sum + card.title.length + card.description.length + (card.footer?.text.length ?? 0) + (card.author?.name.length ?? 0)
    + card.fields.reduce((length, field) => length + field.name.length + field.value.length, 0), 0) <= 6000);
});
