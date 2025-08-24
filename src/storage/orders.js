import { readFileSync, writeFileSync } from 'fs';
import path from 'path';

const DATA_FILE = path.resolve('/workspace/data/orders.json');

export function loadOrders() {
	try {
		const raw = readFileSync(DATA_FILE, 'utf8');
		return JSON.parse(raw);
	} catch {
		return {};
	}
}

export function saveOrders(orders) {
	writeFileSync(DATA_FILE, JSON.stringify(orders, null, 2), 'utf8');
}

export function upsertOrder(orderCode, order) {
	const orders = loadOrders();
	orders[orderCode] = { ...orders[orderCode], ...order };
	saveOrders(orders);
	return orders[orderCode];
}

export function getOrder(orderCode) {
	const orders = loadOrders();
	return orders[orderCode];
}