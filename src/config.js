import dotenv from 'dotenv';
dotenv.config();

export const config = {
	discordToken: process.env.DISCORD_TOKEN ?? '',
	discordClientId: process.env.DISCORD_CLIENT_ID ?? '',
	discordGuildId: process.env.DISCORD_GUILD_ID ?? '',

	payosClientId: process.env.PAYOS_CLIENT_ID ?? '',
	payosApiKey: process.env.PAYOS_API_KEY ?? '',
	payosChecksumKey: process.env.PAYOS_CHECKSUM_KEY ?? '',

	publicBaseUrl: process.env.PUBLIC_BASE_URL ?? '',
	returnUrl: process.env.RETURN_URL ?? '',
	cancelUrl: process.env.CANCEL_URL ?? '',
	port: parseInt(process.env.PORT ?? '3000', 10)
};