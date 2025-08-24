import { SlashCommandBuilder } from 'discord.js';
import { createPaymentLink } from '../payos/client.js';
import { getProductChoices, findProductById } from '../products.js';
import { config } from '../config.js';

export const data = new SlashCommandBuilder()
	.setName('buy')
	.setDescription('Mua sản phẩm và nhận link thanh toán')
	.addStringOption((option) =>
		option
			.setName('product')
			.setDescription('Chọn sản phẩm')
			.setRequired(true)
			.addChoices(...getProductChoices())
	);

export async function execute(interaction) {
	const productId = interaction.options.getString('product', true);
	const product = findProductById(productId);
	if (!product) {
		return interaction.reply({ content: 'Sản phẩm không tồn tại.', ephemeral: true });
	}

	const orderCode = Math.floor(Date.now() / 1000); // simple unique code
	const description = `${product.name} cho ${interaction.user.tag}`;

	await interaction.deferReply({ ephemeral: true });

	const { checkoutUrl } = await createPaymentLink({
		orderCode,
		amount: product.amount,
		description,
		returnUrl: config.returnUrl,
		cancelUrl: config.cancelUrl,
		buyerName: interaction.user.username,
		buyerEmail: undefined
	});

	return interaction.editReply({ content: `Link thanh toán: ${checkoutUrl}` });
}

export default { data, execute };