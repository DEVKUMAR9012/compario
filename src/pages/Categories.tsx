import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Layers, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import {
  CATEGORIES,
  ELECTRONICS_CATEGORIES,
  ELECTRONICS_CATEGORY,
  MOBILITY_CATEGORIES,
  OTHER_CATEGORIES,
} from '../data/categories';
import { fetchProductStats } from '../lib/api';
import { getCatalogStats } from '../lib/catalogUtils';

export default function Categories() {
  const [showElectronics, setShowElectronics] = useState(false);

  const { data: stats } = useQuery({
    queryKey: ['product-stats'],
    queryFn: fetchProductStats,
    staleTime: 30_000,
  });

  const catalogStats = getCatalogStats(stats);
  const categoryCounts = catalogStats.categoryCounts;
  const totalCount = catalogStats.total;
  const electronicsCount = ELECTRONICS_CATEGORIES.reduce(
    (sum, cat) => sum + (categoryCounts[cat.id] || 0),
    0
  );

  return (
    <div className="flex flex-col space-y-8 pb-20">
      {/* Page Header */}
      <div className="bg-surface border border-border rounded-3xl p-8 sm:p-12 relative overflow-hidden shadow-sm">
        <div className="max-w-2xl relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold mb-4">
            <Layers className="w-3.5 h-3.5" />
            <span>Live Product Catalog</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-text-primary tracking-tight mb-3">
            Browse All Product Categories
          </h1>
          <p className="text-text-secondary text-base sm:text-lg mb-6">
            Compare live prices across electronics, fashion, home &amp; kitchen, beauty, sports, books &amp; daily essentials. Open any category to discover offers across Amazon, Flipkart, Myntra, Ajio, Nykaa, Croma, Decathlon, BigBasket &amp; more.
          </p>
          <div className="flex flex-wrap gap-4 text-xs font-medium text-text-primary">
            <div className="flex items-center gap-1.5 bg-background border border-border px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-success" />
              <span>{CATEGORIES.length} Categories</span>
            </div>
            <div className="flex items-center gap-1.5 bg-background border border-border px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-success" />
              <span>{totalCount} Tracked Products</span>
            </div>
            <div className="flex items-center gap-1.5 bg-background border border-border px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-success" />
              <span>Live Multi-Store Discovery</span>
            </div>
          </div>
        </div>

        {/* Ambient background glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
      </div>

      {/* Electronics Umbrella Button Card */}
      <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <ELECTRONICS_CATEGORY.icon className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-text-primary">Electronics Hub</h2>
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  {ELECTRONICS_CATEGORIES.length} Categories · {electronicsCount} Tracked
                </span>
              </div>
              <p className="mt-1 text-sm text-text-secondary">
                {ELECTRONICS_CATEGORY.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowElectronics((prev) => !prev)}
              aria-expanded={showElectronics}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 cursor-pointer"
            >
              <span>
                {showElectronics
                  ? 'Hide Electronics Categories'
                  : `Show All ${ELECTRONICS_CATEGORIES.length} Electronics`}
              </span>
              {showElectronics ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            <Link
              to="/search?category=electronics"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
            >
              <span>Browse All Electronics</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {showElectronics && (
          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 md:grid-cols-2 lg:grid-cols-3">
            {ELECTRONICS_CATEGORIES.map((category) => {
              const count = categoryCounts[category.id] || 0;
              return (
                <div
                  key={category.id}
                  className="bg-surface border border-border rounded-2xl p-5 hover:border-primary/40 hover:shadow-md transition-all duration-300 flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center gap-3.5 mb-3">
                      <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-105 transition-transform">
                        <category.icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-text-primary group-hover:text-primary transition-colors">
                          {category.name}
                        </h3>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            count > 0
                              ? 'bg-success/10 text-success'
                              : 'bg-background border border-border text-text-secondary'
                          }`}
                        >
                          {count > 0 ? `${count} Tracked` : 'Live Discovery Ready'}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-text-secondary mb-4 leading-relaxed">
                      {category.description}
                    </p>
                  </div>

                  <Link
                    to={`/search?category=${category.id}`}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-primary/5 hover:bg-primary text-primary hover:text-white transition-all font-semibold text-xs border border-transparent hover:border-primary/20"
                  >
                    <span>{count > 0 ? `Browse ${count} ${category.name}` : `Explore ${category.name}`}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lifestyle & Everyday Categories */}
      <div>
        <h2 className="mb-4 text-lg font-bold text-text-primary">Lifestyle, Home &amp; Essentials</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
          {OTHER_CATEGORIES.map((category) => {
            const count = categoryCounts[category.id] || 0;
            return (
              <div
                key={category.id}
                className="bg-surface border border-border rounded-2xl p-6 sm:p-8 hover:border-primary/40 hover:shadow-lg transition-all duration-300 flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                        <category.icon className="w-7 h-7" />
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-text-primary group-hover:text-primary transition-colors">
                          {category.name}
                        </h3>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            count > 0
                              ? 'bg-success/10 text-success'
                              : 'bg-background border border-border text-text-secondary'
                          }`}
                        >
                          {count > 0 ? `${count} Tracked` : 'Live Store Discovery Ready'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-text-secondary mb-6 leading-relaxed">
                    {category.description}
                  </p>
                </div>

                <Link
                  to={`/search?category=${category.id}`}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-primary/5 hover:bg-primary text-primary hover:text-white transition-all font-semibold text-sm border border-transparent hover:border-primary/20"
                >
                  <span>
                    {count > 0 ? `Browse ${count} ${category.name}` : `Explore Live ${category.name}`}
                  </span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>

      {/* Cars, Bikes & Musical Instruments */}
      <div>
        <h2 className="mb-4 text-lg font-bold text-text-primary">Vehicles, Bikes &amp; Instruments</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {MOBILITY_CATEGORIES.map((category) => {
            const count = categoryCounts[category.id] || 0;
            return (
              <div
                key={category.id}
                className="bg-surface border border-border rounded-2xl p-6 hover:border-primary/40 hover:shadow-lg transition-all duration-300 flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center gap-3.5 mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                      <category.icon className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-text-primary group-hover:text-primary transition-colors">
                        {category.name}
                      </h3>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          count > 0
                            ? 'bg-success/10 text-success'
                            : 'bg-background border border-border text-text-secondary'
                        }`}
                      >
                        {count > 0 ? `${count} Tracked` : 'Live Portal Search'}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-text-secondary mb-5 leading-relaxed">
                    {category.description}
                  </p>
                </div>

                <Link
                  to={`/search?category=${category.id}`}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-primary/5 hover:bg-primary text-primary hover:text-white transition-all font-semibold text-sm border border-transparent hover:border-primary/20"
                >
                  <span>Explore {category.name}</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
