const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MessageFlags } = require('discord.js');

Object.assign(process.env, {
  DISCORD_TOKEN: 'test', DISCORD_CLIENT_ID: '111111111111111111',
  SERVICE_TOKEN: 't'.repeat(32), BACKEND_URL: 'http://backend.test', SITE_URL: 'https://sanctum.test',
});
const { showJournal } = require('../src/services/journal');
const commands = require('../src/services/commands');

test('the private journal paginates stable quest numbers and opens ranking in place', async () => {
  const player = { id: '222222222222222222', points: 1500, status: 'approved' };
  const snapshot = {
    leagueName: 'Sanctum 2',
    quests: Array.from({ length: 61 }, (_, index) => ({
      id: String(index), title: { tr: `Görev ${index + 1}` }, rewardMode: 'fixed', points: 3,
      totalLimit: 1, tags: ['drop', 'currency'],
    })),
    completions: [{ questId: '0' }],
    leaderboard: [player],
  };
  const listeners = {};
  let payload;
  let filter;
  const interaction = {
    user: player,
    async editReply(reply) {
      payload = reply;
      return {
        createMessageComponentCollector(options) {
          filter = options.filter;
          return { on(event, listener) { listeners[event] = listener; } };
        },
      };
    },
  };
  await showJournal(interaction, snapshot);
  const embed = () => payload.embeds[0].toJSON();
  const button = label => payload.components[0].toJSON().components.find(item => item.label === label);
  const click = async label => {
    const selection = { user: player, customId: button(label).custom_id, update: async reply => { payload = reply; } };
    assert.ok(filter(selection));
    assert.ok(!filter({ ...selection, user: { id: 'other' } }));
    await listeners.collect(selection);
  };
  assert.equal(embed().author.name, 'Sanctum 2');
  assert.equal(embed().footer.text, 'Sayfa 1/8 · 61 görev');
  assert.equal(embed().fields.length, 8);
  assert.match(embed().fields[0].value, /\*\*3 puan\*\* · Kapandı · Drop · Currency/);
  assert.equal(button('Önceki').disabled, true);
  assert.equal(button('Web sitesi').url, 'https://sanctum.test');
  assert.deepEqual(payload.allowedMentions.parse, []);
  for (let i = 0; i < 7; i++) await click('Sonraki');
  assert.equal(embed().fields.at(-1).name, '61. Görev 61');
  assert.equal(button('Sonraki').disabled, true);
  await click('Sıralama');
  assert.equal(embed().title, 'Liderlik tablosu');
  assert.match(embed().description, /\*\*1\.500 puan\*\*/);
  await click('Görevler');
  assert.equal(embed().fields[0].name, '1. Görev 1');
  listeners.end();
  assert.deepEqual(payload.components, []);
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
