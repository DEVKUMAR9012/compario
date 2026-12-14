import mongoose from 'mongoose';

const priceAlertSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    userEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    productId: {
      type: String,
      required: true,
      index: true,
    },
    targetPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    triggeredAt: {
      type: Date,
      default: null,
    },
    lastNotifiedPrice: {
      type: Number,
      default: null,
    },
    channels: {
      email: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: true },
      telegram: { type: Boolean, default: true },
    },
    lastDelivery: {
      email: { type: String, default: '' },
      whatsapp: { type: String, default: '' },
      telegram: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

priceAlertSchema.index({ userId: 1, productId: 1 });

export const PriceAlert = mongoose.model('PriceAlert', priceAlertSchema);
