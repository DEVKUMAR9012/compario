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
    // The notification destination is editable and is never proof of ownership.
    verifiedPhone: { type: String, unique: true, sparse: true },
    phoneVerifiedAt: Date,
    phoneReview: {
      type: new mongoose.Schema({
        phone: String,
        code: String,
        reviewerId: String,
        recipient: String,
        expiresAt: Date,
        rejected: Boolean,
      }, { _id: false }),
      default: undefined,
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
    searchTopics: { type: [String], default: [] },
    feedEvents: {
      type: [{
        _id: false,
        type: { type: String, enum: ['search', 'view', 'category', 'wishlist', 'alert'], required: true },
        topic: String,
        productId: String,
        at: { type: Number, required: true },
      }],
      default: [],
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
