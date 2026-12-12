import mongoose from 'mongoose';

const wishlistItemSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    index: true,
  },
  productId: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

wishlistItemSchema.index({ userId: 1, productId: 1 }, { unique: true });

export const WishlistItem = mongoose.model('WishlistItem', wishlistItemSchema);
