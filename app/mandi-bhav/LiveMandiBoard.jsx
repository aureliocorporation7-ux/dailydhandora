'use client';

import { useState, useMemo } from 'react';

function formatPrice(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '—';
  return `₹${num.toLocaleString('en-IN')}`;
}

export default function LiveMandiBoard({ liveData }) {
  const marketList = useMemo(() => {
    const raw = liveData?.markets ? Object.values(liveData.markets) : [];
    return raw.sort((a, b) => (a.priority || 99) - (b.priority || 99));
  }, [liveData]);

  const [selectedSlug, setSelectedSlug] = useState(() => marketList[0]?.slug || 'all');
  const [searchQuery, setSearchQuery] = useState('');

  if (marketList.length === 0) {
    return (
      <section className="mb-10 p-6 rounded-2xl bg-neutral-900/70 border border-neutral-800 text-center">
        <p className="text-base sm:text-lg font-bold text-white mb-1">
          आधिकारिक मंडी लाइव बोर्ड तैयार है
        </p>
        <p className="text-sm text-gray-400">
          मेड़ता सिटी, नागौर, कुचामन, डेगाना व डीडवाना मंडियों में नीलामी के भाव आते ही यहाँ लाइव तालिका अपडेट हो जाएगी।
        </p>
      </section>
    );
  }

  const activeMarket = selectedSlug === 'all'
    ? null
    : marketList.find(m => m.slug === selectedSlug) || marketList[0];

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const displayedRows = (() => {
    const rows = [];
    const sourceMarkets = selectedSlug === 'all' ? marketList : (activeMarket ? [activeMarket] : []);

    for (const m of sourceMarkets) {
      const marketRows = Array.isArray(m.rows) && m.rows.length > 0 ? m.rows : (m.summaryRates || []);
      for (const r of marketRows) {
        const hay = `${r.crop || ''} ${r.cropEnglish || ''} ${r.variety || ''} ${m.hindiName || ''}`.toLowerCase();
        if (normalizedQuery && !hay.includes(normalizedQuery)) continue;
        rows.push({
          ...r,
          marketHindi: m.shortName || m.hindiName,
          arrivalDate: m.hindiDate || m.arrivalDate || '',
        });
      }
    }
    return rows;
  })();

  return (
    <section className="mb-12 rounded-2xl bg-neutral-900/80 border border-neutral-800 overflow-hidden shadow-2xl">
      {/* Top Bar */}
      <div className="p-4 sm:p-6 border-b border-neutral-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-gradient-to-r from-emerald-950/50 via-neutral-900 to-neutral-900">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              आधिकारिक Agmarknet लाइव रेट
            </span>
            {activeMarket?.hindiDate ? (
              <span className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full font-semibold">
                दिनांक: {activeMarket.hindiDate}
              </span>
            ) : liveData?.latestHindiDate ? (
              <span className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full font-semibold">
                नवीनतम अपडेट: {liveData.latestHindiDate}
              </span>
            ) : null}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white">
            {activeMarket ? `${activeMarket.hindiName} के लाइव भाव` : 'जिले की सभी प्रमुख मंडियों के ताज़ा भाव'}
          </h2>
        </div>

        {/* Crop Filter Input */}
        <div className="w-full lg:w-72">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="फसल खोजें (जैसे: जीरा, मूंग, ग्वार)..."
            aria-label="फसल का नाम खोजें"
            className="w-full px-4 py-2.5 rounded-xl bg-neutral-950 border border-neutral-700 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary transition-colors"
          />
        </div>
      </div>

      {/* Mandi Tabs */}
      <div className="px-4 sm:px-6 pt-4 pb-2 flex items-center gap-2 overflow-x-auto border-b border-neutral-800/70 bg-neutral-950/40">
        {marketList.map((m) => {
          const isActive = selectedSlug === m.slug;
          return (
            <button
              key={m.slug}
              type="button"
              onClick={() => setSelectedSlug(m.slug)}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border ${
                isActive
                  ? 'bg-primary text-black border-primary shadow-md'
                  : 'bg-neutral-900 text-gray-300 border-neutral-800 hover:border-neutral-600 hover:text-white'
              }`}
            >
              {m.shortName || m.hindiName}
              <span className={`ml-1.5 text-[11px] ${isActive ? 'text-black/75' : 'text-gray-500'}`}>
                ({(m.rows?.length || m.summaryRates?.length || 0)})
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSelectedSlug('all')}
          className={`shrink-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border ${
            selectedSlug === 'all'
              ? 'bg-primary text-black border-primary shadow-md'
              : 'bg-neutral-900 text-gray-300 border-neutral-800 hover:border-neutral-600 hover:text-white'
          }`}
        >
          सभी मंडियां ({marketList.length})
        </button>
      </div>

      {/* Live Rate Table */}
      <div className="overflow-x-auto">
        {displayedRows.length === 0 ? (
          <div className="py-10 px-4 text-center text-sm text-gray-400">
            खोजी गई फसल इस मंडी में आज उपलब्ध नहीं है। अन्य मंडी टैब या "सभी मंडियां" पर क्लिक करें।
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-950/80 text-xs uppercase tracking-wider text-gray-400 border-b border-neutral-800">
                {selectedSlug === 'all' && <th className="py-3.5 px-4 font-bold">मंडी</th>}
                <th className="py-3.5 px-4 font-bold">फसल (जिंस)</th>
                <th className="py-3.5 px-4 font-bold hidden sm:table-cell">किस्म / ग्रेड</th>
                <th className="py-3.5 px-4 font-bold text-right text-amber-400">न्यूनतम</th>
                <th className="py-3.5 px-4 font-bold text-right text-sky-300">मॉडल</th>
                <th className="py-3.5 px-4 font-bold text-right text-emerald-400">अधिकतम</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/70 text-sm">
              {displayedRows.map((row, idx) => (
                <tr key={`${row.marketHindi}-${row.crop}-${row.variety}-${idx}`} className="hover:bg-white/[0.03] transition-colors">
                  {selectedSlug === 'all' && (
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-white block">{row.marketHindi}</span>
                      <span className="text-[11px] text-gray-500">{row.arrivalDate}</span>
                    </td>
                  )}
                  <td className="py-3.5 px-4">
                    <span className="font-bold text-white block">{row.crop}</span>
                    {row.cropEnglish && (
                      <span className="text-[11px] text-gray-500">{row.cropEnglish}</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 hidden sm:table-cell text-xs text-gray-400">
                    {row.variety || 'सामान्य'} {row.grade ? `• ${row.grade}` : ''}
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-amber-300 whitespace-nowrap">
                    {formatPrice(row.min)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-gray-200 whitespace-nowrap">
                    {formatPrice(row.modal)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-emerald-400 whitespace-nowrap">
                    {formatPrice(row.max)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Table Footer */}
      <div className="px-4 sm:px-6 py-3 bg-neutral-950/60 border-t border-neutral-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs text-gray-500">
        <span>सभी भाव प्रति क्विंटल (₹/Quintal) में हैं।</span>
        <span>स्रोत: कृषि उपज मंडी समिति (Agmarknet / data.gov.in)</span>
      </div>
    </section>
  );
}
