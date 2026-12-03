const { Events, MessageFlags, RESTJSONErrorCodes } = require('discord.js');

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (!interaction.isChatInputCommand()) {
      return;
    }

    const command = interaction.client.commands.get(interaction.commandName);

    if (!command) {
      console.warn(`[interactions] No command found for "${interaction.commandName}".`);
      return;
    }

    try {
      await command.execute(interaction);
    } catch (error) {
      const code = error.code ?? error.cause?.code;
      console.error(`[interactions] Command failed: ${interaction.commandName}`, code ?? error.message);

      if (code === RESTJSONErrorCodes.UnknownInteraction) return;
      if (!interaction.replied && !interaction.deferred &&
          (code === 'EAI_AGAIN' || Date.now() - interaction.createdTimestamp >= 3000)) return;

      const response = {
        content: 'Bu komut çalıştırılırken bir hata oluştu.',
        flags: MessageFlags.Ephemeral,
      };

      try {
        if (interaction.replied) {
          await interaction.followUp(response);
        } else if (interaction.deferred) {
          await interaction.editReply({ content: response.content, components: [] });
        } else {
          await interaction.reply(response);
        }
      } catch (replyError) {
        const replyCode = replyError.code ?? replyError.cause?.code;
        if (replyCode !== RESTJSONErrorCodes.UnknownInteraction) {
          console.error(`[interactions] Error reply failed: ${interaction.commandName}`, replyCode ?? replyError.message);
        }
      }
    }
  },
};
