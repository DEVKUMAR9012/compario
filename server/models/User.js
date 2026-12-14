import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    googleId: {
      type: String,
      sparse: true,
    },
    avatar: {
      type: String,
      default: '',
    },
    authProvider: {
      type: String,
      enum: ['local', 'google', 'otp'],
      default: 'local',
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    telegramChatId: {
      type: String,
      trim: true,
      default: '',
    },
    telegramUsername: {
      type: String,
      trim: true,
      default: '',
    },
    whatsappPhone: {
      type: String,
      trim: true,
      default: '',
    },
    whatsappApiKey: {
      type: String,
      trim: true,
      default: '',
    },
    alertChannels: {
      email: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: true },
      telegram: { type: Boolean, default: true },
    },
    wishlist: [
      {
        type: String, // product IDs
      },
    ],
    priceAlerts: [
      {
        productId: String,
        targetPrice: Number,
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
