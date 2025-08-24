import express from 'express';
import cors from 'cors';
import { config } from '../config.js';
import { verifyWebhookPayload } from '../payos/client.js';
import { upsertOrder, getOrder } from '../storage/orders.js';

export async function startWebhookServer() {
	const app = express();
	app.use(cors());
	app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));

	app.get('/health', (req, res) => {
		res.json({ ok: true });
	});

	app.post('/webhook/payos', (req, res) => {
		const signature = req.get('x-payos-signature') || req.get('x-signature') || '';
		const isValid = verifyWebhookPayload(req.body, signature);
		if (!isValid) {
			return res.status(400).json({ ok: false, error: 'invalid signature' });
		}

		const event = req.body;
		const orderCode = String(event?.data?.orderCode ?? event?.orderCode ?? '');
		const amount = event?.data?.amount ?? event?.amount;
		const status = event?.data?.status ?? event?.status ?? 'processing';
		if (orderCode) {
			upsertOrder(orderCode, { status, amount, event });
		}
		return res.json({ ok: true });
	});

	return new Promise((resolve) => {
		app.listen(config.port, () => {
			console.log(`Webhook server listening on :${config.port}`);
			resolve();
		});
	});
}