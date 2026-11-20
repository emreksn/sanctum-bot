const fs = require('node:fs');
const path = require('node:path');

function loadEvents(client) {
  const eventsPath = path.join(__dirname, '..', 'events');
  const eventFiles = fs.readdirSync(eventsPath).filter((file) => file.endsWith('.js'));

  for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    const event = require(filePath);

    if (!event.name || !event.execute) {
      console.warn(`[events] Skipped ${file}: missing "name" or "execute".`);
      continue;
    }

    if (event.once) {
      client.once(event.name, (...args) => Promise.resolve(event.execute(...args)).catch(error => console.error(`[events] ${event.name}: ${error.message}`)));
    } else {
      client.on(event.name, (...args) => Promise.resolve(event.execute(...args)).catch(error => console.error(`[events] ${event.name}: ${error.message}`)));
    }
  }
}

module.exports = { loadEvents };
