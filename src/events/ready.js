const { Events } = require('discord.js');
const { startBoard } = require('../services/board');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`${client.user.tag} olarak giriş yapıldı.`);
    if (!client.stopBoard) client.stopBoard = startBoard(client);
  },
};
