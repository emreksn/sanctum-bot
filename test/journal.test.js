const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MessageFlags } = require('discord.js');

Object.assign(process.env, {
  DISCORD_TOKEN: 'test', DISCORD_CLIENT_ID: '111111111111111111',
  SERVICE_TOKEN: 't'.repeat(32), BACKEND_URL: 'http://backend.test', SITE_URL: 'https://sanctum.test',
});
const commands = require('../src/services/commands');

test('/hedefler replies once with the full board and no page controls', async t => {
  const snapshot = {
    quests: [], completions: [],
    leaderboard: [{ id: '222222222222222222', points: 1500, status: 'approved' }],
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json(snapshot));
  const replies = [];
  await commands.get('hedefler').execute({
    user: { id: '222222222222222222', username: 'Exile' }, guildId: '999999999999999999',
    async deferReply(options) { assert.equal(options.flags, MessageFlags.Ephemeral); },
    async editReply(reply) { replies.push(reply); },
  });
  assert.equal(replies.length, 1);
  assert.deepEqual(replies[0].components, []);
  assert.equal(replies[0].embeds.length, 1);
  assert.match(replies[0].embeds[0].toJSON().fields[0].value, /1\.500 puan/);
});

test('a rejected service token renders an explicit private error', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'unauthorized' }, { status: 401 }));
  let payload;
  await commands.get('hedefler').execute({
    user: { id: '222222222222222222', username: 'Exile' }, guildId: '999999999999999999',
    async deferReply(options) { assert.equal(options.flags, MessageFlags.Ephemeral); },
    async editReply(reply) { payload = reply; },
  });
  const embed = payload.embeds[0].toJSON();
  assert.equal(embed.title, 'Botun lig erişimi reddedildi');
  assert.match(embed.description, /servis anahtarı/);
  assert.deepEqual(payload.components, []);
});
