export const products = [
	{ id: 'vip1', name: 'VIP 1 tháng', amount: 50000 },
	{ id: 'vip3', name: 'VIP 3 tháng', amount: 120000 },
	{ id: 'vip12', name: 'VIP 12 tháng', amount: 420000 }
];

export function findProductById(productId) {
	return products.find((product) => product.id === productId);
}

export function getProductChoices() {
	return products.map((product) => ({
		label: `${product.name} — ${product.amount.toLocaleString('vi-VN')}đ`,
		value: product.id
	}));
}