import mongoose from 'mongoose';

const listingSchema = new mongoose.Schema({
  store: {
    type: String,
    required: true,
    trim: true,
  },
  url: {
    type: String,
    required: true,
    trim: true,
  },
  canonicalUrl: {
    type: String,
    trim: true,
  },
  price: {
    type: Number,
    required: true,
    min: 0,
  },
  mrp: {
    type: Number,
    min: 0,
  },
  currency: {
    type: String,
    default: 'INR',
    trim: true,
  },
  inStock: {
    type: Boolean,
    default: true,
  },
  seller: {
    type: String,
    default: '',
    trim: true,
  },
  shipping: {
    type: String,
    default: '',
    trim: true,
  },
  lastCheckedAt: {
    type: Date,
    default: Date.now,
  },
});

const priceHistorySchema = new mongoose.Schema(
  {
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    store: {
      type: String,
      required: true,
      trim: true,
    },
    inStock: {
      type: Boolean,
      default: true,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const trackedProductSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedName: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
      index: true,
    },
    brand: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    category: {
      type: String,
      default: 'General',
      trim: true,
      index: true,
    },
    image: {
      type: String,
      default: '',
    },
    images: {
      type: [String],
      default: [],
    },
    specs: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    mrp: {
      type: Number,
      default: 0,
      min: 0,
    },
    bankOffers: {
      type: [
        new mongoose.Schema(
          {
            bank: { type: String, trim: true, default: '' },
            title: { type: String, trim: true, default: '' },
            discountText: { type: String, trim: true, default: '' },
            discountValue: { type: Number, default: 0 },
            maxDiscount: { type: Number, default: 0 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    specsUpdatedAt: {
      type: Date,
      default: null,
    },
    listings: {
      type: [listingSchema],
      default: [],
    },
    lowestPrice: {
      type: Number,
      default: 0,
    },
    highestPrice: {
      type: Number,
      default: 0,
    },
    avgPrice90D: {
      type: Number,
      default: 0,
    },
    currentBestPrice: {
      type: Number,
      default: 0,
    },
    currentBestStore: {
      type: String,
      default: '',
      trim: true,
    },
    priceHistory: {
      type: [priceHistorySchema],
      default: [],
    },
    addedBy: {
      type: String,
      default: '',
    },
    trackCount: {
      type: Number,
      default: 1,
      min: 0,
    },
  },
  { timestamps: true }
);

trackedProductSchema.index({ 'listings.canonicalUrl': 1 });
trackedProductSchema.index({ 'listings.url': 1 });

export const TrackedProduct = mongoose.model('TrackedProduct', trackedProductSchema);
