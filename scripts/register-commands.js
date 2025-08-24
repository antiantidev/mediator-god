import { REST, Routes } from 'discord.js';
import { config } from '../src/config.js';
import buy from '../src/commands/buy.js';

async function main() {
	const commands = [buy.data.toJSON()];
	const rest = new REST({ version: '10' }).setToken(config.discordToken);
	await rest.put(
		Routes.applicationGuildCommands(config.discordClientId, config.discordGuildId),
		{ body: commands }
	);
	console.log('Đăng ký slash commands thành công');
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});