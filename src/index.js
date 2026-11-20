const { Client, GatewayIntentBits } = require('discord.js');
const { config } = require('./config/env');
const { loadCommands } = require('./handlers/command-handler');
const { loadEvents } = require('./handlers/event-handler');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!config.backendUrl || !config.serviceToken || config.serviceToken.length < 32 || !config.guildId) {
  throw new Error('BACKEND_URL, SERVICE_TOKEN (en az 32 karakter) ve DISCORD_GUILD_ID gereklidir.');
}
new URL(config.backendUrl);
let activeClient;
let stopping = false;
const healthPath = path.join(os.tmpdir(), 'sanctum-bot-health');
const healthTimer = setInterval(() => {
  if (activeClient?.isReady()) fs.writeFileSync(healthPath, String(Date.now()));
}, 15000);
function shutdown() {
  stopping = true; clearInterval(healthTimer);
  activeClient?.stopBoard?.(); activeClient?.destroy();
  fs.rmSync(healthPath, { force: true });
  process.exit(0);
}
process.once('SIGTERM', shutdown); process.once('SIGINT', shutdown);

const ILK_GIRIS_BEKLEMESI_MS = 5000;
const MAKSIMUM_GIRIS_BEKLEMESI_MS = 60000;

function bekle(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function discordGirisiniBaslat() {
  let deneme = 0;

  while (!stopping) {
    const client = new Client({
      intents: [GatewayIntentBits.Guilds],
    });

    client.commands = loadCommands();
    loadEvents(client);
    activeClient = client;

    try {
      await client.login(config.discordToken);
      return;
    } catch (error) {
      client.destroy();
      deneme += 1;
      const beklemeSuresi = Math.min(
        ILK_GIRIS_BEKLEMESI_MS * (2 ** (deneme - 1)),
        MAKSIMUM_GIRIS_BEKLEMESI_MS,
      );

      console.error(
        `[discord] Giriş başarısız (${error.code || error.message}). ` +
        `${beklemeSuresi / 1000} saniye sonra tekrar denenecek.`,
      );
      await bekle(beklemeSuresi);
    }
  }
}

void discordGirisiniBaslat();
