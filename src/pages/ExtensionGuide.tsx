import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  Download,
  Laptop,
  Puzzle,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  UtensilsCrossed,
} from 'lucide-react';

export default function ExtensionGuide() {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyExtensionsUrl = async () => {
    try {
      await navigator.clipboard.writeText('chrome://extensions');
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      {/* Hero */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-10 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <Puzzle className="w-3.5 h-3.5 text-emerald-700" />
              100% Free · Manifest V3 Browser Extension
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
              Install Compario on Google Chrome, Edge &amp; Brave — Free
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Get BuyHatke-style live price comparison overlays on Amazon, Flipkart, Croma &amp; Myntra plus real-time Zomato, Swiggy &amp; Magicpin food cart bill comparison directly in your browser tab.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 shrink-0">
            <a
              href="/downloads/compario-extension.zip"
              download="compario-extension.zip"
              className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-emerald-700 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-800"
            >
              <Download className="w-4 h-4" />
              Download Extension (.zip)
            </a>
            <span className="text-[11px] text-center text-slate-500">
              v1.0.0 · Ready for Chrome, Edge &amp; Brave
            </span>
          </div>
        </div>

        {/* Highlights */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-100">
          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
            <TrendingDown className="w-5 h-5 text-emerald-700 mb-2" />
            <h2 className="text-sm font-bold text-slate-900">Instant Store Price Check</h2>
            <p className="mt-1 text-xs text-slate-600">
              Automatically compares active product pages across Amazon, Flipkart, Croma &amp; Reliance Digital.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
            <UtensilsCrossed className="w-5 h-5 text-emerald-700 mb-2" />
            <h2 className="text-sm font-bold text-slate-900">Live Food Cart Sync</h2>
            <p className="mt-1 text-xs text-slate-600">
              Reads visible Zomato/Swiggy dishes, delivery, GST &amp; platform fees to show exact rupee savings.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
            <Laptop className="w-5 h-5 text-emerald-700 mb-2" />
            <h2 className="text-sm font-bold text-slate-900">Cloud or Localhost Mode</h2>
            <p className="mt-1 text-xs text-slate-600">
              Pre-configured for Compario Live Cloud with a 1-click toggle to local development (`:5001`).
            </p>
          </div>
        </div>
      </section>

      {/* 3-Step Chrome Install */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-950">How to Install Free in Google Chrome (30 Seconds)</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              No Chrome Web Store payment needed — runs natively using Chrome Developer Mode.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyExtensionsUrl}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {copiedUrl ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Copied chrome://extensions
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy chrome://extensions
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200 p-5 space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
              1
            </span>
            <h3 className="text-sm font-bold text-slate-900">Download &amp; Extract ZIP</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Click <strong>Download Extension (.zip)</strong> above and extract it into any permanent folder (on Windows, right-click → Extract All). On this PC you can directly select <code className="rounded bg-slate-100 px-1 py-0.5 font-semibold">C:\Compario\extension</code>.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 p-5 space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
              2
            </span>
            <h3 className="text-sm font-bold text-slate-900">Enable Developer Mode</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Open a new Chrome tab, paste <code className="rounded bg-slate-100 px-1 py-0.5 font-semibold">chrome://extensions</code> into the address bar, and turn ON <strong>Developer mode</strong> in the top-right corner.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 p-5 space-y-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">
              3
            </span>
            <h3 className="text-sm font-bold text-slate-900">Click Load Unpacked</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Click <strong>Load unpacked</strong> in the top-left, choose your extracted folder, and pin the Compario icon. Open Amazon, Flipkart, Zomato, or Swiggy to test live comparison!
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Want a public 1-click store link at <strong>$0 cost</strong>? Microsoft Edge Add-ons Store accepts this exact Manifest V3 <code className="bg-white px-1 py-0.5 rounded border border-emerald-200">.zip</code> for free (Google Chrome Web Store charges a $5 USD one-time developer registration fee).
            </span>
          </div>
          <Link
            to="/food"
            className="shrink-0 font-semibold text-emerald-800 hover:underline"
          >
            Try Food Compare →
          </Link>
        </div>
      </section>

      {/* Privacy & Permissions */}
      <section id="privacy" className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-700" />
          <h2 className="text-lg font-bold text-slate-950">Privacy &amp; Permissions Policy</h2>
        </div>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          The Compario Browser Extension reads only product metadata (product title, visible INR price, store URL) or visible restaurant dish/fee breakdowns on supported Indian shopping and food-delivery tabs when visited. It does <strong>not</strong> collect browsing history across unrelated websites, passwords, payment credentials, or personal messages.
        </p>
        <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
          <li><strong>activeTab</strong>: Reads visible title/price/cart details on the active shopping or food tab to display price comparisons.</li>
          <li><strong>storage</strong>: Saves your chosen backend mode (Cloud vs Localhost) and temporary restaurant cart comparison state locally in your browser.</li>
          <li><strong>host_permissions</strong>: Allows fetching live cross-store prices from the Compario API and rendering the non-intrusive comparison overlay on supported Indian stores.</li>
        </ul>
      </section>
    </div>
  );
}
