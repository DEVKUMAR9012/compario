import mongoose from 'mongoose';

const otpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    purpose: {
      type: String,
      enum: ['signup', 'login', 'reset'],
      required: true,
    },
    otp: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      // Auto-delete after TTL (10 minutes)
      index: { expireAfterSeconds: 0 },
    },
    attempts: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Legacy codes without a purpose will expire via the existing TTL index.
otpSchema.index({ email: 1, purpose: 1 }, {
  unique: true,
  partialFilterExpression: { purpose: { $exists: true } },
});

export const OTP = mongoose.model('OTP', otpSchema);
