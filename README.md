# Discord Bot Thanh Toán payOS

## Cài đặt

1. Sao chép file `.env.example` thành `.env` và điền giá trị:
   - DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID
   - PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY
   - PUBLIC_BASE_URL (URL public cho webhook), RETURN_URL, CANCEL_URL, PORT

2. Cài đặt dependencies:
```bash
npm install
```

3. Đăng ký slash commands (guild):
```bash
npm run deploy:commands
```

4. Chạy bot (dev):
```bash
npm run dev
```

## Tính năng
- Lệnh `/buy` chọn sản phẩm và nhận link thanh toán payOS
- Webhook xác nhận thanh toán và gửi DM xác nhận

## Cấu trúc thư mục
```
src/
  commands/
    buy.js
    products.js
  payos/
    client.js
  storage/
    orders.js
  webhook/
    server.js
  bot/
    client.js
  config.js
  index.js
scripts/
  register-commands.js
```