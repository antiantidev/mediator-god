import axios from 'axios';
import crypto from 'crypto';
import { config } from '../config.js';
import { upsertOrder } from '../storage/orders.js';

const API_BASE = 'https://api.payos.vn/v2';

function getHeaders() {
	return {
		'x-client-id': config.payosClientId,
		'x-api-key': config.payosApiKey,
		'Content-Type': 'application/json'
	};
}

export async function createPaymentLink({ orderCode, amount, description, returnUrl, cancelUrl, buyerName, buyerEmail }) {
	const payload = {
		orderCode,
		amount,
		description,
		returnUrl,
		cancelUrl,
		buyerName,
		buyerEmail
	};
	const { data } = await axios.post(`${API_BASE}/payment-requests`, payload, { headers: getHeaders() });
	const checkoutUrl = data?.data?.checkoutUrl || data?.data?.paymentLink || data?.data?.shortLink;

	upsertOrder(String(orderCode), {
		status: 'created',
		amount,
		description,
		checkoutUrl
	});
	return { checkoutUrl, raw: data };
}

export function verifyWebhookPayload(body, hmacHeader) {
	// Some PayOS docs provide a checksum key HMAC SHA256 of body
	const secret = config.payosChecksumKey;
	const computed = crypto.createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex');
	return computed === (hmacHeader || '').toLowerCase();
}