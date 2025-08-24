import { Client, GatewayIntentBits, Collection, Events } from 'discord.js';
import { config } from '../config.js';

export function createDiscordClient(commands) {
	const client = new Client({ intents: [GatewayIntentBits.Guilds] });
	client.commands = new Collection();
	for (const cmd of commands) {
		client.commands.set(cmd.data.name, cmd);
	}

	client.once(Events.ClientReady, (c) => {
		console.log(`Đăng nhập thành công: ${c.user.tag}`);
	});

	client.on(Events.InteractionCreate, async (interaction) => {
		if (!interaction.isChatInputCommand()) return;
		const command = client.commands.get(interaction.commandName);
		if (!command) return;
		try {
			await command.execute(interaction);
		} catch (error) {
			console.error(error);
			if (interaction.deferred || interaction.replied) {
				await interaction.followUp({ content: 'Có lỗi xảy ra khi thực thi lệnh.', ephemeral: true });
			} else {
				await interaction.reply({ content: 'Có lỗi xảy ra khi thực thi lệnh.', ephemeral: true });
			}
		}
	});

	async function start() {
		await client.login(config.discordToken);
		return client;
	}

	return { client, start };
}