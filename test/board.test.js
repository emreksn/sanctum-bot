const { test } = require('node:test');
const assert = require('node:assert/strict');

Object.assign(process.env, {
  DISCORD_TOKEN: 'test', DISCORD_CLIENT_ID: '111111111111111111',
  SERVICE_TOKEN: 't'.repeat(32), BACKEND_URL: 'http://backend.test', SITE_URL: 'https://sanctum.test',
});
const { loadCommands } = require('../src/handlers/command-handler');
const { updateBoard, embeds } = require('../src/services/board');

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
    async editReply(reply) { assert.match(reply, /Canlı lig tablosunu aç/); },
  };

  await commands.get('tablo').execute(interaction);
  assert.deepEqual([sends, edits, pins, stored.messageId], [1, 0, 1, '1']);
  assert.match(payload.embeds[0].toJSON().description, /\[Web sitesi\]\(https:\/\/sanctum\.test\)/);
  assert.deepEqual(payload.allowedMentions.parse, []);

  snapshot.leaderboard.push({ id: interaction.user.id, points: 6, status: 'approved' });
  await Promise.all([commands.get('tablo').execute(interaction), updateBoard(client)]);
  assert.deepEqual([sends, edits, pins, stored.messageId], [1, 2, 1, '1']);
  assert.match(payload.embeds[0].toJSON().description, /\*\*6 puan\*\*/);

  message = undefined;
  await updateBoard(client);
  assert.deepEqual([sends, edits, pins, stored.messageId], [2, 2, 2, '2']);
});

test('a large league keeps the rankings and quest list within Discord embed limits', () => {
  const quests = Array.from({ length: 61 }, (_, index) => ({
    id: String(index), title: { tr: 'Uzun görev '.repeat(12) }, rewardMode: 'tiers',
    rewardScope: 'shared', tiers: Array(100).fill(1_000_000),
  }));
  const leaderboard = Array.from({ length: 25 }, () => ({ id: '222222222222222222', points: 1_000_000, status: 'approved' }));
  const cards = embeds({ quests, leaderboard, completions: [] }).map(embed => embed.toJSON());
  assert.equal(cards.length, 2);
  assert.match(cards[0].description, /13 yarışmacı daha/);
  assert.match(cards[1].description, /Tam görev listesi/);
  assert.ok(cards.every(card => card.description.length <= 4096));
  assert.ok(cards.reduce((sum, card) =>
    sum + card.title.length + card.description.length + (card.footer?.text.length ?? 0) + (card.author?.name.length ?? 0), 0) <= 6000);
});
