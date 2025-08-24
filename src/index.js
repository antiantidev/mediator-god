import { createDiscordClient } from './bot/client.js';
import buy from './commands/buy.js';
import { startWebhookServer } from './webhook/server.js';

async function main() {
	const commands = [buy];
	const { start } = createDiscordClient(commands);
	await startWebhookServer();
	await start();
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});