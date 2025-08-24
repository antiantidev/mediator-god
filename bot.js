const {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const express = require("express");
const crypto = require("crypto");
const axios = require("axios");
const mongoose = require("mongoose");

// Cấu hình
const config = {
  discord: {
    token: "7tKWT_RBUEmbH73_6yVPvqN7mWQ7WIPy",
    clientId: "369903938440527873",
    guildId: "1260419711347462195",
  },
  payos: {
    clientId: "YOUR_PAYOS_CLIENT_ID",
    apiKey: "YOUR_PAYOS_API_KEY",
    checksumKey: "YOUR_PAYOS_CHECKSUM_KEY",
    baseUrl: "https://api-merchant.payos.vn",
  },
  webhook: {
    port: 3000,
    baseUrl: "YOUR_DOMAIN", // Ví dụ: https://yourdomain.com
  },
  mongodb: {
    uri: "mongodb://localhost:27017/midman_trading", // hoặc MongoDB Atlas URI
  },
};

// MongoDB Schemas
const userSchema = new mongoose.Schema({
  discordId: { type: String, required: true, unique: true },
  username: { type: String, required: true },
  discriminator: { type: String },
  avatar: String,
  totalTrades: { type: Number, default: 0 },
  completedTrades: { type: Number, default: 0 },
  totalVolume: { type: Number, default: 0 },
  rating: { type: Number, default: 5.0, min: 0, max: 5 },
  reputation: { type: Number, default: 0 },
  isBlocked: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const transactionSchema = new mongoose.Schema({
  transactionId: { type: String, required: true, unique: true },
  buyer: {
    discordId: { type: String, required: true },
    username: String,
    confirmed: { type: Boolean, default: false },
    confirmDate: Date,
  },
  seller: {
    discordId: { type: String, required: true },
    username: String,
    confirmed: { type: Boolean, default: false },
    confirmDate: Date,
  },
  amount: { type: Number, required: true },
  description: { type: String, required: true },
  status: {
    type: String,
    enum: [
      "waiting_payment",
      "paid",
      "delivering",
      "completed",
      "cancelled",
      "disputed",
      "refunded",
    ],
    default: "waiting_payment",
  },
  paymentInfo: {
    orderCode: Number,
    paymentUrl: String,
    paidAt: Date,
    paymentMethod: String,
    paymentData: Object,
  },
  channelInfo: {
    channelId: String,
    guildId: String,
  },
  timeline: [
    {
      action: String,
      actor: String,
      timestamp: { type: Date, default: Date.now },
      data: Object,
    },
  ],
  dispute: {
    isDisputed: { type: Boolean, default: false },
    reason: String,
    reporter: String,
    reportedAt: Date,
    resolution: String,
    resolvedAt: Date,
    resolvedBy: String,
  },
  fees: {
    serviceFee: { type: Number, default: 0 },
    paymentFee: { type: Number, default: 0 },
    totalFee: { type: Number, default: 0 },
  },
  metadata: {
    ipAddress: String,
    userAgent: String,
    location: String,
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  completedAt: Date,
  cancelledAt: Date,
});

const disputeSchema = new mongoose.Schema({
  disputeId: { type: String, required: true, unique: true },
  transactionId: { type: String, required: true },
  reporter: {
    discordId: String,
    username: String,
  },
  reported: {
    discordId: String,
    username: String,
  },
  reason: { type: String, required: true },
  description: String,
  evidence: [
    {
      type: String, // 'image', 'text', 'file'
      content: String,
      uploadedAt: { type: Date, default: Date.now },
    },
  ],
  status: {
    type: String,
    enum: ["pending", "investigating", "resolved", "dismissed"],
    default: "pending",
  },
  resolution: {
    decision: String, // 'refund', 'release', 'partial'
    amount: Number,
    reason: String,
    resolvedBy: String,
    resolvedAt: Date,
  },
  adminNotes: [
    {
      admin: String,
      note: String,
      timestamp: { type: Date, default: Date.now },
    },
  ],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const activityLogSchema = new mongoose.Schema({
  userId: String,
  action: String,
  details: Object,
  ipAddress: String,
  timestamp: { type: Date, default: Date.now },
});

// Models
const User = mongoose.model("User", userSchema);
const Transaction = mongoose.model("Transaction", transactionSchema);
const Dispute = mongoose.model("Dispute", disputeSchema);
const ActivityLog = mongoose.model("ActivityLog", activityLogSchema);

class DiscordMidmanBot {
  constructor() {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
      ],
    });

    this.app = express();
    this.app.use(express.json());

    this.setupDiscordEvents();
    this.setupWebhook();
    this.connectDatabase();
  }

  async connectDatabase() {
    try {
      await mongoose.connect(config.mongodb.uri, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
      });
      console.log("✅ Kết nối MongoDB thành công!");

      // Tạo indexes để tối ưu performance
      await this.createIndexes();
    } catch (error) {
      console.error("❌ Lỗi kết nối MongoDB:", error);
      process.exit(1);
    }
  }

  async createIndexes() {
    try {
      // User indexes
      await User.createIndex({ discordId: 1 });
      await User.createIndex({ username: 1 });
      await User.createIndex({ totalTrades: -1 });
      await User.createIndex({ rating: -1 });

      // Transaction indexes
      await Transaction.createIndex({ transactionId: 1 });
      await Transaction.createIndex({ "buyer.discordId": 1 });
      await Transaction.createIndex({ "seller.discordId": 1 });
      await Transaction.createIndex({ status: 1 });
      await Transaction.createIndex({ createdAt: -1 });
      await Transaction.createIndex({ "paymentInfo.orderCode": 1 });

      // Dispute indexes
      await Dispute.createIndex({ disputeId: 1 });
      await Dispute.createIndex({ transactionId: 1 });
      await Dispute.createIndex({ status: 1 });

      console.log("✅ Tạo database indexes thành công!");
    } catch (error) {
      console.error("❌ Lỗi tạo indexes:", error);
    }
  }

  setupDiscordEvents() {
    this.client.once("ready", async () => {
      console.log(
        `🤖 Bot đã sẵn sàng! Đăng nhập với tên ${this.client.user.tag}`
      );
    });

    this.client.on("interactionCreate", async (interaction) => {
      if (interaction.isCommand()) {
        await this.handleSlashCommand(interaction);
      } else if (interaction.isButton()) {
        await this.handleButtonInteraction(interaction);
      }
    });
  }

  setupWebhook() {
    // Webhook để nhận thông báo từ PayOS
    this.app.post("/payos-webhook", async (req, res) => {
      try {
        const { code, desc, data, signature } = req.body;

        // Xác thực signature từ PayOS
        if (!this.verifyPayOSSignature(req.body, signature)) {
          return res.status(400).json({ error: "Invalid signature" });
        }

        if (code === "00" && data.status === "PAID") {
          await this.handlePaymentSuccess(data);
        }

        res.json({ success: true });
      } catch (error) {
        console.error("Webhook error:", error);
        res.status(500).json({ error: "Internal server error" });
      }
    });

    this.app.listen(config.webhook.port, () => {
      console.log(
        `🔗 Webhook server đang chạy trên port ${config.webhook.port}`
      );
    });
  }

  async handleSlashCommand(interaction) {
    const { commandName } = interaction;

    // Kiểm tra và tạo user profile nếu chưa có
    await this.ensureUserExists(interaction.user);

    switch (commandName) {
      case "create-trade":
        await this.createTrade(interaction);
        break;
      case "my-trades":
        await this.showUserTrades(interaction);
        break;
      case "trade-stats":
        await this.showTradeStats(interaction);
        break;
      case "cancel-trade":
        await this.cancelTrade(interaction);
        break;
      case "dispute":
        await this.createDispute(interaction);
        break;
      case "user-profile":
        await this.showUserProfile(interaction);
        break;
    }
  }

  async ensureUserExists(discordUser) {
    try {
      let user = await User.findOne({ discordId: discordUser.id });

      if (!user) {
        user = new User({
          discordId: discordUser.id,
          username: discordUser.username,
          discriminator: discordUser.discriminator,
          avatar: discordUser.avatar,
        });
        await user.save();

        // Log hoạt động
        await this.logActivity(discordUser.id, "user_registered", {
          username: discordUser.username,
        });
      } else {
        // Cập nhật thông tin user nếu có thay đổi
        let needsUpdate = false;
        if (user.username !== discordUser.username) {
          user.username = discordUser.username;
          needsUpdate = true;
        }
        if (user.discriminator !== discordUser.discriminator) {
          user.discriminator = discordUser.discriminator;
          needsUpdate = true;
        }
        if (user.avatar !== discordUser.avatar) {
          user.avatar = discordUser.avatar;
          needsUpdate = true;
        }

        if (needsUpdate) {
          user.updatedAt = new Date();
          await user.save();
        }
      }

      return user;
    } catch (error) {
      console.error("Lỗi khi tạo/cập nhật user:", error);
      return null;
    }
  }

  async createTrade(interaction) {
    const buyer = interaction.user;
    const seller = interaction.options.getUser("seller");
    const amount = interaction.options.getInteger("amount");
    const description = interaction.options.getString("description");

    if (buyer.id === seller.id) {
      return interaction.reply({
        content: "❌ Bạn không thể tạo giao dịch với chính mình!",
        ephemeral: true,
      });
    }

    // Kiểm tra user có bị block không
    const buyerData = await User.findOne({ discordId: buyer.id });
    const sellerData = await User.findOne({ discordId: seller.id });

    if (buyerData?.isBlocked || sellerData?.isBlocked) {
      return interaction.reply({
        content: "❌ Một trong hai người dùng đã bị khóa tài khoản!",
        ephemeral: true,
      });
    }

    // Đảm bảo seller tồn tại trong database
    await this.ensureUserExists(seller);

    // Tạo transaction ID unique
    const transactionId = this.generateTransactionId();

    // Tạo private channel
    const guild = interaction.guild;
    const privateChannel = await guild.channels.create({
      name: `trade-${transactionId.slice(-6)}`,
      type: ChannelType.GuildText,
      permissionOverwrites: [
        {
          id: guild.roles.everyone,
          deny: [PermissionFlagsBits.ViewChannel],
        },
        {
          id: buyer.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
          ],
        },
        {
          id: seller.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
          ],
        },
        {
          id: this.client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ManageChannels,
          ],
        },
      ],
    });

    // Tạo payment link từ PayOS
    const paymentData = await this.createPayOSPayment(
      transactionId,
      amount,
      description
    );

    if (!paymentData.success) {
      await privateChannel.delete();
      return interaction.reply({
        content: "❌ Không thể tạo link thanh toán. Vui lòng thử lại!",
        ephemeral: true,
      });
    }

    // Tính phí dịch vụ (2% + phí PayOS)
    const serviceFee = Math.ceil(amount * 0.02);
    const paymentFee = Math.ceil(amount * 0.005); // Phí PayOS ước tính
    const totalFee = serviceFee + paymentFee;

    // Lưu transaction vào MongoDB
    const transaction = new Transaction({
      transactionId: transactionId,
      buyer: {
        discordId: buyer.id,
        username: buyer.username,
      },
      seller: {
        discordId: seller.id,
        username: seller.username,
      },
      amount: amount,
      description: description,
      status: "waiting_payment",
      paymentInfo: {
        orderCode: paymentData.orderCode,
        paymentUrl: paymentData.checkoutUrl,
      },
      channelInfo: {
        channelId: privateChannel.id,
        guildId: guild.id,
      },
      fees: {
        serviceFee: serviceFee,
        paymentFee: paymentFee,
        totalFee: totalFee,
      },
      timeline: [
        {
          action: "transaction_created",
          actor: buyer.id,
          data: {
            amount: amount,
            description: description,
            seller: seller.username,
          },
        },
      ],
    });

    await transaction.save();

    // Cập nhật số lượng giao dịch của user
    await User.updateOne(
      { discordId: buyer.id },
      { $inc: { totalTrades: 1 }, $set: { updatedAt: new Date() } }
    );

    // Log hoạt động
    await this.logActivity(buyer.id, "transaction_created", {
      transactionId: transactionId,
      seller: seller.id,
      amount: amount,
    });

    // Tạo embed thông tin giao dịch
    const embed = new EmbedBuilder()
      .setTitle("🔄 Giao Dịch Mới")
      .setColor(0x3498db)
      .addFields(
        { name: "👤 Người mua", value: `<@${buyer.id}>`, inline: true },
        { name: "👥 Người bán", value: `<@${seller.id}>`, inline: true },
        {
          name: "💰 Số tiền",
          value: `${amount.toLocaleString()} VND`,
          inline: true,
        },
        {
          name: "💳 Phí dịch vụ",
          value: `${totalFee.toLocaleString()} VND`,
          inline: true,
        },
        {
          name: "💸 Tổng thanh toán",
          value: `${(amount + totalFee).toLocaleString()} VND`,
          inline: true,
        },
        { name: "📝 Mô tả", value: description, inline: false },
        {
          name: "🆔 Mã giao dịch",
          value: `\`${transactionId}\``,
          inline: true,
        },
        { name: "📊 Trạng thái", value: "Đang chờ thanh toán", inline: true }
      )
      .setTimestamp()
      .setFooter({ text: "Midman Trading System" });

    const paymentButton = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("💳 Thanh toán ngay")
        .setStyle(ButtonStyle.Link)
        .setURL(paymentData.checkoutUrl),
      new ButtonBuilder()
        .setCustomId(`cancel_trade_${transactionId}`)
        .setLabel("❌ Hủy giao dịch")
        .setStyle(ButtonStyle.Danger)
    );

    await privateChannel.send({
      content: `Chào mừng <@${buyer.id}> và <@${seller.id}>! 🎉\n\n**Hướng dẫn giao dịch:**\n1. 👤 **Người mua** thanh toán qua link bên dưới\n2. 🤖 **Bot** sẽ thông báo khi nhận được tiền\n3. 👥 **Người bán** giao hàng/dịch vụ\n4. ✅ **Cả hai** xác nhận hoàn thành giao dịch\n\n⚠️ **Lưu ý:** Phí dịch vụ 2% sẽ được tính vào tổng thanh toán`,
      embeds: [embed],
      components: [paymentButton],
    });

    await interaction.reply({
      content: `✅ Đã tạo giao dịch thành công! Vui lòng vào kênh <#${privateChannel.id}> để tiến hành.\n📋 Mã giao dịch: \`${transactionId}\``,
      ephemeral: true,
    });
  }

  async handlePaymentSuccess(paymentData) {
    try {
      const orderCode = paymentData.orderCode;

      // Tìm transaction trong MongoDB
      const transaction = await Transaction.findOne({
        "paymentInfo.orderCode": orderCode,
        status: "waiting_payment",
      });

      if (!transaction) {
        console.log("❌ Không tìm thấy giao dịch cho orderCode:", orderCode);
        return;
      }

      // Cập nhật transaction
      transaction.status = "paid";
      transaction.paymentInfo.paidAt = new Date();
      transaction.paymentInfo.paymentData = paymentData;
      transaction.timeline.push({
        action: "payment_completed",
        actor: "system",
        data: {
          amount: paymentData.amount,
          orderCode: orderCode,
        },
      });
      transaction.updatedAt = new Date();

      await transaction.save();

      // Log hoạt động
      await this.logActivity(transaction.buyer.discordId, "payment_completed", {
        transactionId: transaction.transactionId,
        amount: paymentData.amount,
        orderCode: orderCode,
      });

      const channel = this.client.channels.cache.get(
        transaction.channelInfo.channelId
      );
      if (!channel) return;

      const embed = new EmbedBuilder()
        .setTitle("✅ Thanh Toán Thành Công!")
        .setColor(0x27ae60)
        .addFields(
          {
            name: "💰 Số tiền",
            value: `${paymentData.amount.toLocaleString()} VND`,
            inline: true,
          },
          {
            name: "🕒 Thời gian",
            value: new Date().toLocaleString("vi-VN"),
            inline: true,
          },
          {
            name: "📊 Trạng thái",
            value: "Đã thanh toán - Chờ giao hàng",
            inline: false,
          }
        )
        .setDescription(
          "🎉 **Tiền đã được chuyển vào tài khoản trung gian!**\n\n📦 **Người bán** có thể bắt đầu giao hàng/cung cấp dịch vụ.\n✅ Sau khi hoàn thành, cả hai bên cần xác nhận để giải ngân."
        )
        .setTimestamp();

      const confirmButtons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`confirm_delivery_${transaction.transactionId}`)
          .setLabel("📦 Xác nhận đã giao hàng")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`confirm_received_${transaction.transactionId}`)
          .setLabel("✅ Xác nhận đã nhận hàng")
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`dispute_${transaction.transactionId}`)
          .setLabel("⚠️ Báo cáo tranh chấp")
          .setStyle(ButtonStyle.Secondary)
      );

      await channel.send({ embeds: [embed], components: [confirmButtons] });
    } catch (error) {
      console.error("❌ Lỗi xử lý thanh toán thành công:", error);
    }
  }

  async handleButtonInteraction(interaction) {
    const [action, type, transactionId] = interaction.customId.split("_");

    if (!transactionId) return;

    const transaction = await Transaction.findOne({
      transactionId: transactionId,
    });
    if (!transaction) {
      return interaction.reply({
        content: "❌ Không tìm thấy giao dịch!",
        ephemeral: true,
      });
    }

    const userId = interaction.user.id;
    const isBuyer = userId === transaction.buyer.discordId;
    const isSeller = userId === transaction.seller.discordId;

    if (!isBuyer && !isSeller) {
      return interaction.reply({
        content: "❌ Bạn không có quyền thực hiện hành động này!",
        ephemeral: true,
      });
    }

    switch (type) {
      case "delivery":
        await this.handleConfirmDelivery(interaction, transaction, isSeller);
        break;
      case "received":
        await this.handleConfirmReceived(interaction, transaction, isBuyer);
        break;
      case "trade":
        if (action === "cancel") {
          await this.processCancelTrade(transaction, interaction);
        }
        break;
      case transactionId: // For dispute button
        if (action === "dispute") {
          await this.handleDisputeButton(interaction, transaction);
        }
        break;
    }
  }

  async handleConfirmDelivery(interaction, transaction, isSeller) {
    if (!isSeller) {
      return interaction.reply({
        content: "❌ Chỉ người bán mới có thể xác nhận giao hàng!",
        ephemeral: true,
      });
    }

    if (transaction.seller.confirmed) {
      return interaction.reply({
        content: "⚠️ Bạn đã xác nhận giao hàng rồi!",
        ephemeral: true,
      });
    }

    transaction.seller.confirmed = true;
    transaction.seller.confirmDate = new Date();
    transaction.timeline.push({
      action: "delivery_confirmed",
      actor: interaction.user.id,
      data: { username: interaction.user.username },
    });
    transaction.updatedAt = new Date();

    await transaction.save();

    await this.logActivity(interaction.user.id, "delivery_confirmed", {
      transactionId: transaction.transactionId,
    });

    await interaction.reply({
      content: "📦 Đã xác nhận giao hàng thành công!",
      ephemeral: true,
    });

    if (transaction.buyer.confirmed && transaction.seller.confirmed) {
      await this.completeTransaction(transaction, interaction);
    } else {
      await this.updateTransactionStatus(transaction, interaction.channel);
    }
  }

  async handleConfirmReceived(interaction, transaction, isBuyer) {
    if (!isBuyer) {
      return interaction.reply({
        content: "❌ Chỉ người mua mới có thể xác nhận nhận hàng!",
        ephemeral: true,
      });
    }

    if (transaction.buyer.confirmed) {
      return interaction.reply({
        content: "⚠️ Bạn đã xác nhận nhận hàng rồi!",
        ephemeral: true,
      });
    }

    transaction.buyer.confirmed = true;
    transaction.buyer.confirmDate = new Date();
    transaction.timeline.push({
      action: "received_confirmed",
      actor: interaction.user.id,
      data: { username: interaction.user.username },
    });
    transaction.updatedAt = new Date();

    await transaction.save();

    await this.logActivity(interaction.user.id, "received_confirmed", {
      transactionId: transaction.transactionId,
    });

    await interaction.reply({
      content: "✅ Đã xác nhận nhận hàng thành công!",
      ephemeral: true,
    });

    if (transaction.buyer.confirmed && transaction.seller.confirmed) {
      await this.completeTransaction(transaction, interaction);
    } else {
      await this.updateTransactionStatus(transaction, interaction.channel);
    }
  }

  async completeTransaction(transaction, interaction) {
    transaction.status = "completed";
    transaction.completedAt = new Date();
    transaction.timeline.push({
      action: "transaction_completed",
      actor: "system",
      data: {},
    });

    await transaction.save();

    // Cập nhật thống kê user
    await User.updateOne(
      { discordId: transaction.buyer.discordId },
      {
        $inc: {
          completedTrades: 1,
          totalVolume: transaction.amount,
          reputation: 1,
        },
        $set: { updatedAt: new Date() },
      }
    );

    await User.updateOne(
      { discordId: transaction.seller.discordId },
      {
        $inc: {
          completedTrades: 1,
          totalVolume: transaction.amount,
          reputation: 1,
        },
        $set: { updatedAt: new Date() },
      }
    );

    // Log hoạt động cho cả hai
    await this.logActivity(
      transaction.buyer.discordId,
      "transaction_completed",
      {
        transactionId: transaction.transactionId,
        role: "buyer",
        amount: transaction.amount,
      }
    );

    await this.logActivity(
      transaction.seller.discordId,
      "transaction_completed",
      {
        transactionId: transaction.transactionId,
        role: "seller",
        amount: transaction.amount,
      }
    );

    const embed = new EmbedBuilder()
      .setTitle("🎉 Giao Dịch Hoàn Thành!")
      .setColor(0x27ae60)
      .addFields(
        {
          name: "💰 Số tiền",
          value: `${transaction.amount.toLocaleString()} VND`,
          inline: true,
        },
        {
          name: "👤 Người mua",
          value: `<@${transaction.buyer.discordId}>`,
          inline: true,
        },
        {
          name: "👥 Người bán",
          value: `<@${transaction.seller.discordId}>`,
          inline: true,
        },
        { name: "📝 Mô tả", value: transaction.description, inline: false },
        {
          name: "🆔 Mã giao dịch",
          value: `\`${transaction.transactionId}\``,
          inline: false,
        }
      )
      .setDescription(
        "✅ **Giao dịch đã hoàn thành thành công!**\n\n💸 Tiền sẽ được chuyển đến người bán trong vòng 5-10 phút.\n🏆 Cả hai bạn đã nhận được điểm uy tín!\n\n🙏 Cảm ơn bạn đã sử dụng dịch vụ Midman Trading!"
      )
      .setTimestamp();

    const channel = interaction.channel;
    await channel.send({ embeds: [embed] });

    // Tự động xóa channel sau 60 giây
    setTimeout(async () => {
      try {
        await channel.delete();
      } catch (error) {
        console.error("❌ Lỗi khi xóa channel:", error);
      }
    }, 60000);
  }

  async updateTransactionStatus(transaction, channel) {
    const embed = new EmbedBuilder()
      .setTitle("📊 Trạng Thái Giao Dịch")
      .setColor(0xf39c12)
      .addFields(
        {
          name: "👤 Người mua xác nhận",
          value: transaction.buyer.confirmed
            ? "✅ Đã xác nhận"
            : "⏳ Chưa xác nhận",
          inline: true,
        },
        {
          name: "👥 Người bán xác nhận",
          value: transaction.seller.confirmed
            ? "✅ Đã xác nhận"
            : "⏳ Chưa xác nhận",
          inline: true,
        }
      )
      .setDescription("⚠️ **Cần cả hai bên xác nhận để hoàn thành giao dịch!**")
      .setTimestamp();

    await channel.send({ embeds: [embed] });
  }

  async showUserTrades(interaction) {
    const userId = interaction.user.id;
    const status = interaction.options.getString("status") || "all";

    try {
      let query = {
        $or: [{ "buyer.discordId": userId }, { "seller.discordId": userId }],
      };

      if (status !== "all") {
        query.status = status;
      }

      const transactions = await Transaction.find(query)
        .sort({ createdAt: -1 })
        .limit(10);

      if (transactions.length === 0) {
        return interaction.reply({
          content: "📝 Bạn chưa có giao dịch nào!",
          ephemeral: true,
        });
      }

      const embed = new EmbedBuilder()
        .setTitle("📋 Giao Dịch Của Bạn")
        .setColor(0x3498db)
        .setDescription(`Hiển thị ${transactions.length} giao dịch gần nhất`)
        .setTimestamp();

      transactions.forEach((tx, index) => {
        const role = tx.buyer.discordId === userId ? "Mua" : "Bán";
        const partner =
          tx.buyer.discordId === userId
            ? tx.seller.username
            : tx.buyer.username;
        const statusEmoji = this.getStatusEmoji(tx.status);

        embed.addFields({
          name: `${index + 1}. ${statusEmoji} ${tx.transactionId.slice(-8)}`,
          value: `**Vai trò:** ${role} | **Đối tác:** ${partner}\n**Số tiền:** ${tx.amount.toLocaleString()} VND\n**Ngày:** ${tx.createdAt.toLocaleDateString(
            "vi-VN"
          )}`,
          inline: true,
        });
      });

      await interaction.reply({ embeds: [embed], ephemeral: true });
    } catch (error) {
      console.error("Lỗi khi lấy danh sách giao dịch:", error);
      await interaction.reply({
        content: "❌ Có lỗi xảy ra khi lấy danh sách giao dịch!",
        ephemeral: true,
      });
    }
  }

  async showTradeStats(interaction) {
    const userId =
      interaction.options.getUser("user")?.id || interaction.user.id;

    try {
      const user = await User.findOne({ discordId: userId });
      if (!user) {
        return interaction.reply({
          content: "❌ Không tìm thấy thông tin người dùng!",
          ephemeral: true,
        });
      }

      // Thống kê chi tiết
      const stats = await Transaction.aggregate([
        {
          $match: {
            $or: [
              { "buyer.discordId": userId },
              { "seller.discordId": userId },
            ],
          },
        },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            totalAmount: { $sum: "$amount" },
          },
        },
      ]);

      const embed = new EmbedBuilder()
        .setTitle("📊 Thống Kê Giao Dịch")
        .setColor(0x9b59b6)
        .setThumbnail(
          `https://cdn.discordapp.com/avatars/${userId}/${user.avatar}.png`
        )
        .addFields(
          { name: "👤 Người dùng", value: `<@${userId}>`, inline: true },
          {
            name: "🔢 Tổng giao dịch",
            value: user.totalTrades.toString(),
            inline: true,
          },
          {
            name: "✅ Hoàn thành",
            value: user.completedTrades.toString(),
            inline: true,
          },
          {
            name: "💰 Tổng khối lượng",
            value: `${user.totalVolume.toLocaleString()} VND`,
            inline: true,
          },
          {
            name: "⭐ Đánh giá",
            value: `${user.rating.toFixed(1)}/5.0`,
            inline: true,
          },
          { name: "🏆 Uy tín", value: user.reputation.toString(), inline: true }
        );

      // Thêm chi tiết theo trạng thái
      if (stats.length > 0) {
        let statusDetails = "";
        stats.forEach((stat) => {
          const emoji = this.getStatusEmoji(stat._id);
          statusDetails += `${emoji} **${this.getStatusText(stat._id)}:** ${
            stat.count
          } (${stat.totalAmount.toLocaleString()} VND)\n`;
        });
        embed.addFields({
          name: "📈 Chi tiết theo trạng thái",
          value: statusDetails,
          inline: false,
        });
      }

      // Tỷ lệ thành công
      const successRate =
        user.totalTrades > 0
          ? ((user.completedTrades / user.totalTrades) * 100).toFixed(1)
          : 0;
      embed.addFields({
        name: "📈 Tỷ lệ thành công",
        value: `${successRate}%`,
        inline: true,
      });

      await interaction.reply({ embeds: [embed], ephemeral: true });
    } catch (error) {
      console.error("Lỗi khi lấy thống kê:", error);
      await interaction.reply({
        content: "❌ Có lỗi xảy ra khi lấy thống kê!",
        ephemeral: true,
      });
    }
  }

  async showUserProfile(interaction) {
    const targetUser = interaction.options.getUser("user") || interaction.user;

    try {
      const user = await User.findOne({ discordId: targetUser.id });
      if (!user) {
        return interaction.reply({
          content: "❌ Không tìm thấy thông tin người dùng!",
          ephemeral: true,
        });
      }

      // Lấy 5 giao dịch gần nhất
      const recentTrades = await Transaction.find({
        $or: [
          { "buyer.discordId": targetUser.id },
          { "seller.discordId": targetUser.id },
        ],
        status: "completed",
      })
        .sort({ completedAt: -1 })
        .limit(5);

      const embed = new EmbedBuilder()
        .setTitle("👤 Hồ Sơ Người Dùng")
        .setColor(0x3498db)
        .setThumbnail(
          `https://cdn.discordapp.com/avatars/${targetUser.id}/${targetUser.avatar}.png`
        )
        .addFields(
          { name: "📛 Tên", value: targetUser.username, inline: true },
          { name: "🆔 Discord ID", value: targetUser.id, inline: true },
          {
            name: "📅 Gia nhập",
            value: user.createdAt.toLocaleDateString("vi-VN"),
            inline: true,
          },
          {
            name: "🔢 Tổng giao dịch",
            value: user.totalTrades.toString(),
            inline: true,
          },
          {
            name: "✅ Hoàn thành",
            value: user.completedTrades.toString(),
            inline: true,
          },
          {
            name: "⭐ Đánh giá",
            value: `${user.rating.toFixed(1)}/5.0`,
            inline: true,
          },
          {
            name: "🏆 Điểm uy tín",
            value: user.reputation.toString(),
            inline: true,
          },
          {
            name: "💰 Tổng khối lượng",
            value: `${user.totalVolume.toLocaleString()} VND`,
            inline: true,
          },
          {
            name: "📊 Trạng thái",
            value: user.isBlocked ? "🚫 Bị khóa" : "✅ Hoạt động",
            inline: true,
          }
        );

      if (recentTrades.length > 0) {
        let recentTradesText = "";
        recentTrades.forEach((trade, index) => {
          const role = trade.buyer.discordId === targetUser.id ? "Mua" : "Bán";
          recentTradesText += `${
            index + 1
          }. **${role}** - ${trade.amount.toLocaleString()} VND (${trade.completedAt.toLocaleDateString(
            "vi-VN"
          )})\n`;
        });
        embed.addFields({
          name: "📋 Giao dịch gần nhất",
          value: recentTradesText,
          inline: false,
        });
      }

      // Tính rank dựa trên uy tín
      const rank =
        (await User.countDocuments({ reputation: { $gt: user.reputation } })) +
        1;
      embed.addFields({ name: "🏅 Xếp hạng", value: `#${rank}`, inline: true });

      await interaction.reply({ embeds: [embed], ephemeral: true });
    } catch (error) {
      console.error("Lỗi khi lấy profile:", error);
      await interaction.reply({
        content: "❌ Có lỗi xảy ra khi lấy thông tin profile!",
        ephemeral: true,
      });
    }
  }

  async createDispute(interaction) {
    const transactionId = interaction.options.getString("transaction_id");
    const reason = interaction.options.getString("reason");
    const description = interaction.options.getString("description");

    try {
      const transaction = await Transaction.findOne({
        transactionId: transactionId,
      });
      if (!transaction) {
        return interaction.reply({
          content: "❌ Không tìm thấy giao dịch với mã này!",
          ephemeral: true,
        });
      }

      const userId = interaction.user.id;
      const isBuyer = userId === transaction.buyer.discordId;
      const isSeller = userId === transaction.seller.discordId;

      if (!isBuyer && !isSeller) {
        return interaction.reply({
          content: "❌ Bạn không có quyền tạo tranh chấp cho giao dịch này!",
          ephemeral: true,
        });
      }

      if (transaction.status === "completed") {
        return interaction.reply({
          content: "❌ Không thể tạo tranh chấp cho giao dịch đã hoàn thành!",
          ephemeral: true,
        });
      }

      if (transaction.dispute.isDisputed) {
        return interaction.reply({
          content: "⚠️ Giao dịch này đã có tranh chấp đang được xử lý!",
          ephemeral: true,
        });
      }

      // Tạo dispute
      const disputeId =
        "DISPUTE_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6);

      const dispute = new Dispute({
        disputeId: disputeId,
        transactionId: transactionId,
        reporter: {
          discordId: userId,
          username: interaction.user.username,
        },
        reported: {
          discordId: isBuyer
            ? transaction.seller.discordId
            : transaction.buyer.discordId,
          username: isBuyer
            ? transaction.seller.username
            : transaction.buyer.username,
        },
        reason: reason,
        description: description,
      });

      await dispute.save();

      // Cập nhật transaction
      transaction.dispute.isDisputed = true;
      transaction.dispute.reason = reason;
      transaction.dispute.reporter = userId;
      transaction.dispute.reportedAt = new Date();
      transaction.status = "disputed";
      transaction.timeline.push({
        action: "dispute_created",
        actor: userId,
        data: {
          disputeId: disputeId,
          reason: reason,
        },
      });

      await transaction.save();

      // Log hoạt động
      await this.logActivity(userId, "dispute_created", {
        transactionId: transactionId,
        disputeId: disputeId,
        reason: reason,
      });

      const embed = new EmbedBuilder()
        .setTitle("⚠️ Tranh Chấp Đã Được Tạo")
        .setColor(0xe74c3c)
        .addFields(
          { name: "🆔 Mã tranh chấp", value: disputeId, inline: true },
          { name: "📄 Giao dịch", value: transactionId, inline: true },
          { name: "📝 Lý do", value: reason, inline: true },
          { name: "📋 Mô tả", value: description || "Không có", inline: false }
        )
        .setDescription(
          "🔍 **Admin sẽ xem xét và xử lý trong vòng 24-48 giờ.**\n\n📞 Vui lòng chuẩn bị các bằng chứng liên quan để hỗ trợ quá trình xử lý."
        )
        .setTimestamp();

      await interaction.reply({ embeds: [embed], ephemeral: true });

      // Thông báo cho channel giao dịch
      const channel = this.client.channels.cache.get(
        transaction.channelInfo.channelId
      );
      if (channel) {
        const disputeEmbed = new EmbedBuilder()
          .setTitle("⚠️ TRANH CHẤP")
          .setColor(0xe74c3c)
          .setDescription(
            `<@${userId}> đã tạo tranh chấp cho giao dịch này.\n\n**Lý do:** ${reason}\n\n🔒 **Giao dịch đã bị tạm dừng. Admin sẽ xem xét và xử lý.**`
          )
          .setTimestamp();

        await channel.send({ embeds: [disputeEmbed] });
      }
    } catch (error) {
      console.error("Lỗi khi tạo tranh chấp:", error);
      await interaction.reply({
        content: "❌ Có lỗi xảy ra khi tạo tranh chấp!",
        ephemeral: true,
      });
    }
  }

  async handleDisputeButton(interaction, transaction) {
    // Tạo modal cho việc báo cáo tranh chấp
    const modal = new ModalBuilder()
      .setCustomId(`dispute_modal_${transaction.transactionId}`)
      .setTitle("⚠️ Báo Cáo Tranh Chấp");

    const reasonInput = new TextInputBuilder()
      .setCustomId("dispute_reason")
      .setLabel("Lý do tranh chấp")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("Ví dụ: Không nhận được hàng, hàng không đúng mô tả...")
      .setRequired(true)
      .setMaxLength(100);

    const descriptionInput = new TextInputBuilder()
      .setCustomId("dispute_description")
      .setLabel("Mô tả chi tiết")
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder("Mô tả chi tiết vấn đề bạn gặp phải...")
      .setRequired(true)
      .setMaxLength(1000);

    const reasonRow = new ActionRowBuilder().addComponents(reasonInput);
    const descriptionRow = new ActionRowBuilder().addComponents(
      descriptionInput
    );

    modal.addComponents(reasonRow, descriptionRow);

    await interaction.showModal(modal);
  }

  async processCancelTrade(transaction, interaction) {
    if (transaction.status === "paid") {
      return interaction.reply({
        content:
          "❌ Không thể hủy giao dịch đã thanh toán! Vui lòng tạo tranh chấp nếu có vấn đề.",
        ephemeral: true,
      });
    }

    transaction.status = "cancelled";
    transaction.cancelledAt = new Date();
    transaction.timeline.push({
      action: "transaction_cancelled",
      actor: interaction.user.id,
      data: {
        cancelledBy: interaction.user.username,
      },
    });

    await transaction.save();

    // Log hoạt động
    await this.logActivity(interaction.user.id, "transaction_cancelled", {
      transactionId: transaction.transactionId,
    });

    const embed = new EmbedBuilder()
      .setTitle("❌ Giao Dịch Đã Hủy")
      .setColor(0xe74c3c)
      .setDescription(
        "🔄 **Giao dịch đã được hủy thành công.**\n\n📞 Nếu có vấn đề, vui lòng liên hệ admin."
      )
      .setTimestamp();

    await interaction.channel.send({ embeds: [embed] });

    // Xóa channel sau 30 giây
    setTimeout(async () => {
      try {
        await interaction.channel.delete();
      } catch (error) {
        console.error("Lỗi khi xóa channel:", error);
      }
    }, 30000);

    await interaction.reply({
      content: "✅ Đã hủy giao dịch thành công!",
      ephemeral: true,
    });
  }

  async logActivity(userId, action, details) {
    try {
      const log = new ActivityLog({
        userId: userId,
        action: action,
        details: details,
        timestamp: new Date(),
      });
      await log.save();
    } catch (error) {
      console.error("Lỗi khi log hoạt động:", error);
    }
  }

  getStatusEmoji(status) {
    const statusEmojis = {
      waiting_payment: "⏳",
      paid: "💳",
      delivering: "📦",
      completed: "✅",
      cancelled: "❌",
      disputed: "⚠️",
      refunded: "🔄",
    };
    return statusEmojis[status] || "❓";
  }

  getStatusText(status) {
    const statusTexts = {
      waiting_payment: "Chờ thanh toán",
      paid: "Đã thanh toán",
      delivering: "Đang giao hàng",
      completed: "Hoàn thành",
      cancelled: "Đã hủy",
      disputed: "Tranh chấp",
      refunded: "Đã hoàn tiền",
    };
    return statusTexts[status] || "Không xác định";
  }

  async createPayOSPayment(transactionId, amount, description) {
    try {
      const orderCode = Math.floor(Math.random() * 1000000);

      const data = {
        orderCode: orderCode,
        amount: amount,
        description: description,
        returnUrl: `${config.webhook.baseUrl}/return`,
        cancelUrl: `${config.webhook.baseUrl}/cancel`,
      };

      const signature = this.createPayOSSignature(data);

      const response = await axios.post(
        `${config.payos.baseUrl}/v2/payment-requests`,
        data,
        {
          headers: {
            "x-client-id": config.payos.clientId,
            "x-api-key": config.payos.apiKey,
            "x-partner-code": signature,
          },
        }
      );

      if (response.data.code === "00") {
        return {
          success: true,
          checkoutUrl: response.data.data.checkoutUrl,
          orderCode: orderCode,
        };
      }

      return { success: false };
    } catch (error) {
      console.error("Lỗi tạo PayOS payment:", error);
      return { success: false };
    }
  }

  async refundPayment(transaction) {
    try {
      // Implement refund logic với PayOS API
      console.log(
        `🔄 Đang hoàn tiền cho giao dịch ${transaction.transactionId}`
      );
    } catch (error) {
      console.error("❌ Lỗi hoàn tiền:", error);
    }
  }

  createPayOSSignature(data) {
    const sortedData = Object.keys(data)
      .sort()
      .reduce((result, key) => {
        result[key] = data[key];
        return result;
      }, {});

    const queryString = new URLSearchParams(sortedData).toString();
    return crypto
      .createHmac("sha256", config.payos.checksumKey)
      .update(queryString)
      .digest("hex");
  }

  verifyPayOSSignature(data, signature) {
    const calculatedSignature = this.createPayOSSignature(data);
    return calculatedSignature === signature;
  }

  generateTransactionId() {
    return "TXN_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
  }

  async start() {
    await this.client.login(config.discord.token);
  }
}

// Slash commands registration (chạy riêng để đăng ký commands)
async function registerSlashCommands() {
  const {
    REST,
    Routes,
    SlashCommandBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
  } = require("discord.js");

  const commands = [
    new SlashCommandBuilder()
      .setName("create-trade")
      .setDescription("Tạo giao dịch midman mới")
      .addUserOption((option) =>
        option.setName("seller").setDescription("Người bán").setRequired(true)
      )
      .addIntegerOption((option) =>
        option
          .setName("amount")
          .setDescription("Số tiền giao dịch (VND)")
          .setRequired(true)
          .setMinValue(1000)
          .setMaxValue(100000000)
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("Mô tả giao dịch")
          .setRequired(true)
          .setMaxLength(500)
      ),

    new SlashCommandBuilder()
      .setName("my-trades")
      .setDescription("Xem danh sách giao dịch của bạn")
      .addStringOption((option) =>
        option
          .setName("status")
          .setDescription("Lọc theo trạng thái")
          .setRequired(false)
          .addChoices(
            { name: "Tất cả", value: "all" },
            { name: "Chờ thanh toán", value: "waiting_payment" },
            { name: "Đã thanh toán", value: "paid" },
            { name: "Hoàn thành", value: "completed" },
            { name: "Đã hủy", value: "cancelled" },
            { name: "Tranh chấp", value: "disputed" }
          )
      ),

    new SlashCommandBuilder()
      .setName("trade-stats")
      .setDescription("Xem thống kê giao dịch")
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("Người dùng (để trống để xem của bạn)")
          .setRequired(false)
      ),

    new SlashCommandBuilder()
      .setName("user-profile")
      .setDescription("Xem hồ sơ người dùng")
      .addUserOption((option) =>
        option
          .setName("user")
          .setDescription("Người dùng (để trống để xem của bạn)")
          .setRequired(false)
      ),

    new SlashCommandBuilder()
      .setName("dispute")
      .setDescription("Tạo tranh chấp cho giao dịch")
      .addStringOption((option) =>
        option
          .setName("transaction_id")
          .setDescription("Mã giao dịch")
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("reason")
          .setDescription("Lý do tranh chấp")
          .setRequired(true)
          .addChoices(
            { name: "Không nhận được hàng", value: "not_received" },
            { name: "Hàng không đúng mô tả", value: "wrong_item" },
            { name: "Hàng bị hỏng", value: "damaged" },
            { name: "Người bán không phản hồi", value: "no_response" },
            { name: "Khác", value: "other" }
          )
      )
      .addStringOption((option) =>
        option
          .setName("description")
          .setDescription("Mô tả chi tiết vấn đề")
          .setRequired(false)
          .setMaxLength(1000)
      ),

    // Admin commands
    new SlashCommandBuilder()
      .setName("admin-resolve-dispute")
      .setDescription("[ADMIN] Giải quyết tranh chấp")
      .addStringOption((option) =>
        option
          .setName("dispute_id")
          .setDescription("Mã tranh chấp")
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("decision")
          .setDescription("Quyết định")
          .setRequired(true)
          .addChoices(
            { name: "Hoàn tiền toàn bộ", value: "full_refund" },
            { name: "Giải ngân cho người bán", value: "release_funds" },
            { name: "Hoàn tiền một phần", value: "partial_refund" },
            { name: "Bác bỏ tranh chấp", value: "dismiss" }
          )
      )
      .addStringOption((option) =>
        option
          .setName("reason")
          .setDescription("Lý do quyết định")
          .setRequired(true)
      ),

    new SlashCommandBuilder()
      .setName("admin-user-info")
      .setDescription("[ADMIN] Xem thông tin chi tiết người dùng")
      .addUserOption((option) =>
        option.setName("user").setDescription("Người dùng").setRequired(true)
      ),

    new SlashCommandBuilder()
      .setName("admin-block-user")
      .setDescription("[ADMIN] Khóa/mở khóa người dùng")
      .addUserOption((option) =>
        option.setName("user").setDescription("Người dùng").setRequired(true)
      )
      .addBooleanOption((option) =>
        option
          .setName("block")
          .setDescription("Khóa (true) hoặc mở khóa (false)")
          .setRequired(true)
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Lý do").setRequired(true)
      ),
  ].map((command) => command.toJSON());

  const rest = new REST({ version: "10" }).setToken(config.discord.token);

  try {
    console.log("🔄 Đang đăng ký slash commands...");
    await rest.put(
      Routes.applicationGuildCommands(
        config.discord.clientId,
        config.discord.guildId
      ),
      { body: commands }
    );
    console.log("✅ Đăng ký slash commands thành công!");
  } catch (error) {
    console.error("❌ Lỗi đăng ký commands:", error);
  }
}

// Database cleanup job - chạy mỗi ngày
setInterval(async () => {
  try {
    console.log("🧹 Đang dọn dẹp database...");

    // Xóa activity logs cũ hơn 30 ngày
    await ActivityLog.deleteMany({
      timestamp: { $lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    });

    // Xóa các giao dịch bị hủy cũ hơn 7 ngày
    await Transaction.deleteMany({
      status: "cancelled",
      cancelledAt: { $lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    });

    console.log("✅ Dọn dẹp database hoàn thành!");
  } catch (error) {
    console.error("❌ Lỗi khi dọn dẹp database:", error);
  }
}, 24 * 60 * 60 * 1000); // 24 giờ

// Khởi chạy bot
const bot = new DiscordMidmanBot();
bot.start().catch(console.error);

// Uncomment dòng dưới để đăng ký slash commands lần đầu
// registerSlashCommands().catch(console.error);

module.exports = { DiscordMidmanBot, User, Transaction, Dispute, ActivityLog };
