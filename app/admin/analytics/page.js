'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
    LayoutDashboard,
    BarChart3,
    LogOut,
    Menu,
    X,
    RefreshCw,
    TrendingUp,
    Eye,
    FileText,
    ExternalLink,
    Calendar,
    Clock,
    Search,
    Flame,
    ArrowUpRight,
    ArrowDownRight,
    Radio
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase-client';
import { useRouter } from 'next/navigation';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Cell
} from 'recharts';

const RANGE_OPTIONS = [
    { id: 'today', label: 'Today (आज)' },
    { id: 'yesterday', label: 'Yesterday (कल)' },
    { id: '7d', label: 'Last 7 Days' },
    { id: '30d', label: 'Last 30 Days' },
    { id: 'all', label: 'All Time' },
];

const RANGE_HEADINGS = {
    today: "🔥 Today's Ranked News (आज की टॉप खबरें)",
    yesterday: "📅 Yesterday's Ranked News (कल की टॉप खबरें)",
    '7d': '📈 Last 7 Days Top News',
    '30d': '📊 Last 30 Days Top News',
    all: '🏆 All-Time Viral News',
};

function formatPublishedIST(isoString) {
    if (!isoString) return 'N/A';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return d.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
    });
}

function getISTDateFromISO(isoString) {
    if (!isoString) return null;
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export default function AnalyticsDashboard() {
    const router = useRouter();
    const [data, setData] = useState(null);
    const [range, setRange] = useState('today');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [autoRefresh, setAutoRefresh] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');

    const fetchData = useCallback(async (selectedRange = range, isInitial = false) => {
        if (isInitial) setLoading(true);
        setRefreshing(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/analytics?range=${encodeURIComponent(selectedRange)}`, {
                cache: 'no-store'
            });
            const json = await res.json();
            if (!res.ok) {
                throw new Error(json.error || 'Failed to load analytics');
            }
            setData(json);
        } catch (err) {
            console.error(err);
            setError(err.message || 'Unable to fetch analytics');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [range]);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        fetchData(range, !data);
    }, [range]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!autoRefresh) return;
        const timer = setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                fetchData(range, false);
            }
        }, 30000);
        return () => clearInterval(timer);
    }, [autoRefresh, range, fetchData]);

    const handleLogout = async () => {
        try {
            await signOut(auth);
            router.push('/admin');
        } catch (err) {
            console.error('Logout error:', err);
        }
    };

    const summary = data?.summary || {};
    const topArticles = data?.topArticles || [];
    const topStory = topArticles[0] || null;
    const isHourlyMode = range === 'today' || range === 'yesterday';

    const availableCategories = useMemo(() => {
        const set = new Set();
        topArticles.forEach((a) => {
            if (a.category) set.add(a.category);
        });
        return ['all', ...Array.from(set)];
    }, [topArticles]);

    const filteredArticles = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return topArticles.filter((article) => {
            if (categoryFilter !== 'all' && article.category !== categoryFilter) {
                return false;
            }
            if (q && !(article.headline || '').toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });
    }, [topArticles, categoryFilter, searchQuery]);

    const lastUpdatedTime = useMemo(() => {
        if (!mounted || !data?.generatedAt) return '';
        return new Date(data.generatedAt).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });
    }, [mounted, data?.generatedAt]);

    const showRangeViewsCol = range === '7d' || range === '30d';

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white font-sans">

            {/* Mobile Sidebar Overlay */}
            {sidebarOpen && (
                <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
            )}

            {/* Sidebar */}
            <aside className={`fixed top-0 left-0 h-full w-72 bg-slate-900/95 backdrop-blur-xl border-r border-white/10 z-50 transform transition-transform duration-300 lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
                <div className="p-6 border-b border-white/10 shrink-0">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 to-violet-600 flex items-center justify-center text-xl shadow-lg">
                                📊
                            </div>
                            <div>
                                <h1 className="font-bold text-lg">DailyDhandora</h1>
                                <p className="text-xs text-slate-400">Analytics</p>
                            </div>
                        </div>
                        <button
                            onClick={() => setSidebarOpen(false)}
                            className="lg:hidden p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-all"
                            aria-label="Close menu"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                <nav className="p-4 space-y-2 flex-1 overflow-y-auto dark-scrollbar">
                    <p className="px-4 text-xs text-slate-500 uppercase tracking-wider mb-2">Navigation</p>

                    <Link
                        href="/admin/dashboard?view=content"
                        onClick={() => setSidebarOpen(false)}
                        className="flex items-center gap-3 px-4 py-3.5 hover:bg-white/5 rounded-xl text-slate-400 hover:text-white transition-all"
                    >
                        <LayoutDashboard size={20} />
                        Content
                    </Link>

                    <Link
                        href="/admin/dashboard?view=ai-settings"
                        onClick={() => setSidebarOpen(false)}
                        className="flex items-center gap-3 px-4 py-3.5 hover:bg-purple-500/10 rounded-xl text-slate-400 hover:text-purple-400 transition-all"
                    >
                        <span className="text-lg">🧠</span>
                        <span>AI Brain</span>
                    </Link>

                    <Link href="/admin/analytics" className="flex items-center gap-3 px-4 py-3.5 bg-white/10 rounded-xl text-white font-medium">
                        <BarChart3 size={20} />
                        Analytics
                    </Link>

                    <Link
                        href="/admin/intelligence"
                        onClick={() => setSidebarOpen(false)}
                        className="flex items-center gap-3 px-4 py-3.5 hover:bg-emerald-500/10 rounded-xl text-slate-400 hover:text-emerald-400 transition-all group"
                    >
                        <span className="text-lg group-hover:scale-110 transition-transform">🏛️</span>
                        <span>Business Intel</span>
                        <span className="ml-auto bg-emerald-500/20 text-emerald-400 text-[10px] px-2 py-0.5 rounded-full font-bold animate-pulse">NEW</span>
                    </Link>

                    <div className="pt-4 border-t border-white/10 mt-4">
                        <p className="px-4 text-xs text-slate-500 uppercase tracking-wider mb-3">Quick Info</p>
                        <div className="px-4 py-3 bg-slate-800/30 rounded-xl text-xs text-slate-400 space-y-1.5">
                            <p>⚡ Instant IST daily counters</p>
                            <p>🔥 #1 rank by Today / Range</p>
                            <p>🛡️ Bot-filtered reader views</p>
                        </div>
                    </div>
                </nav>

                <div className="p-4 border-t border-white/10 shrink-0">
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl transition-all font-medium active:scale-[0.98]"
                        aria-label="Logout"
                    >
                        <LogOut size={18} />
                        Logout
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className="lg:ml-72">
                {/* Top Bar */}
                <header className="sticky top-0 z-30 bg-slate-900/80 backdrop-blur-xl border-b border-white/5">
                    <div className="flex items-center justify-between px-4 sm:px-6 h-16 gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <button
                                onClick={() => setSidebarOpen(true)}
                                className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-all"
                                aria-label="Open menu"
                            >
                                <Menu size={24} />
                            </button>
                            <div className="min-w-0">
                                <h2 className="text-base sm:text-lg font-semibold truncate">Real-Time Analytics (IST)</h2>
                                <p className="text-xs text-slate-400 hidden sm:block">
                                    {lastUpdatedTime
                                        ? `Instant Firestore counters • Updated ${lastUpdatedTime} IST`
                                        : 'Real-time per-day article views & rankings'}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                onClick={() => setAutoRefresh((prev) => !prev)}
                                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-all ${
                                    autoRefresh
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                        : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                                }`}
                                title="Auto-refresh every 30 seconds"
                            >
                                <Radio size={14} className={autoRefresh ? 'animate-pulse text-emerald-400' : ''} />
                                <span className="hidden sm:inline">{autoRefresh ? 'Live 30s' : 'Auto'}</span>
                            </button>

                            <button
                                onClick={() => fetchData(range, false)}
                                disabled={refreshing}
                                className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg transition-all text-sm disabled:opacity-50"
                            >
                                <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
                                <span className="hidden sm:inline">Refresh</span>
                            </button>
                        </div>
                    </div>
                </header>

                <div className="p-4 sm:p-6 max-w-7xl mx-auto">
                    {/* Date Range Selector */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6">
                        {RANGE_OPTIONS.map((opt) => {
                            const active = range === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    onClick={() => setRange(opt.id)}
                                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all border ${
                                        active
                                            ? 'bg-gradient-to-r from-purple-600 to-violet-600 text-white border-purple-400/40 shadow-lg shadow-purple-500/20'
                                            : 'bg-slate-800/40 text-slate-300 border-white/10 hover:bg-slate-800 hover:text-white'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>

                    {error && (
                        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-center justify-between">
                            <span>⚠️ {error}</span>
                            <button
                                onClick={() => fetchData(range, false)}
                                className="px-3 py-1 bg-red-500/20 hover:bg-red-500/30 rounded-lg text-xs font-semibold"
                            >
                                Retry
                            </button>
                        </div>
                    )}

                    {loading ? (
                        <div className="space-y-6 animate-pulse">
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                                {[1, 2, 3, 4].map((i) => <div key={i} className="h-32 bg-slate-800/50 rounded-2xl" />)}
                            </div>
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                                <div className="lg:col-span-2 h-72 bg-slate-800/50 rounded-2xl" />
                                <div className="h-72 bg-slate-800/50 rounded-2xl" />
                            </div>
                            <div className="h-80 bg-slate-800/50 rounded-2xl" />
                        </div>
                    ) : (
                        <>
                            {/* 4 KPI Cards */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
                                {/* Card 1: Today's Views */}
                                <div className="bg-gradient-to-br from-emerald-500/15 to-teal-600/5 border border-emerald-500/25 rounded-2xl p-5">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-emerald-400 text-xs font-semibold uppercase tracking-wider">
                                            Today&apos;s Views (आज)
                                        </span>
                                        <div className="w-9 h-9 bg-emerald-500/20 rounded-xl flex items-center justify-center">
                                            <Eye size={18} className="text-emerald-400" />
                                        </div>
                                    </div>
                                    <p className="text-3xl font-bold tracking-tight">
                                        {(summary.todayViews || 0).toLocaleString()}
                                    </p>
                                    <div className="flex items-center gap-2 mt-2 text-xs">
                                        {summary.todayDeltaPercent !== null && summary.todayDeltaPercent !== undefined ? (
                                            <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-semibold ${
                                                summary.todayDeltaPercent >= 0
                                                    ? 'bg-emerald-500/20 text-emerald-300'
                                                    : 'bg-rose-500/20 text-rose-300'
                                            }`}>
                                                {summary.todayDeltaPercent >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                                {summary.todayDeltaPercent >= 0 ? `+${summary.todayDeltaPercent}%` : `${summary.todayDeltaPercent}%`}
                                            </span>
                                        ) : null}
                                        <span className="text-slate-400">
                                            कल (Yesterday): {(summary.yesterdayViews || 0).toLocaleString()}
                                        </span>
                                    </div>
                                </div>

                                {/* Card 2: #1 Ranked Story */}
                                <div className="bg-gradient-to-br from-amber-500/15 to-orange-600/5 border border-amber-500/25 rounded-2xl p-5">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-amber-400 text-xs font-semibold uppercase tracking-wider">
                                            #1 News ({range === 'today' ? 'आज' : range === 'yesterday' ? 'कल' : range.toUpperCase()})
                                        </span>
                                        <div className="w-9 h-9 bg-amber-500/20 rounded-xl flex items-center justify-center">
                                            <Flame size={18} className="text-amber-400" />
                                        </div>
                                    </div>
                                    <p className="text-3xl font-bold tracking-tight text-amber-300">
                                        {topStory ? `${topStory.rangeViews.toLocaleString()}` : '0'}
                                        <span className="text-sm font-medium text-slate-400 ml-1.5">views</span>
                                    </p>
                                    {topStory ? (
                                        <a
                                            href={`/article/${topStory.id}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="mt-2 block text-xs text-slate-300 hover:text-white line-clamp-1 underline-offset-2 hover:underline"
                                            title={topStory.headline}
                                        >
                                            🥇 {topStory.headline}
                                        </a>
                                    ) : (
                                        <p className="mt-2 text-xs text-slate-500">No views in this range yet</p>
                                    )}
                                </div>

                                {/* Card 3: Articles Read */}
                                <div className="bg-gradient-to-br from-blue-500/15 to-indigo-600/5 border border-blue-500/25 rounded-2xl p-5">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-blue-400 text-xs font-semibold uppercase tracking-wider">
                                            Articles Read ({range === 'today' ? 'आज' : range.toUpperCase()})
                                        </span>
                                        <div className="w-9 h-9 bg-blue-500/20 rounded-xl flex items-center justify-center">
                                            <FileText size={18} className="text-blue-400" />
                                        </div>
                                    </div>
                                    <p className="text-3xl font-bold tracking-tight">
                                        {(summary.rangeActiveArticles || 0).toLocaleString()}
                                    </p>
                                    <p className="mt-2 text-xs text-slate-400">
                                        Today active: {(summary.todayActiveArticles || 0).toLocaleString()} • Total DB: {(summary.totalArticles || 0).toLocaleString()}
                                    </p>
                                </div>

                                {/* Card 4: Range / All-Time Total */}
                                <div className="bg-gradient-to-br from-purple-500/15 to-violet-600/5 border border-purple-500/25 rounded-2xl p-5">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-purple-400 text-xs font-semibold uppercase tracking-wider">
                                            {range === 'today' || range === 'all' ? 'All-Time Views' : `${range.toUpperCase()} Total Views`}
                                        </span>
                                        <div className="w-9 h-9 bg-purple-500/20 rounded-xl flex items-center justify-center">
                                            <TrendingUp size={18} className="text-purple-400" />
                                        </div>
                                    </div>
                                    <p className="text-3xl font-bold tracking-tight">
                                        {(range === 'today' || range === 'all'
                                            ? (summary.allTimeTotalViews || 0)
                                            : (summary.rangeViews || 0)
                                        ).toLocaleString()}
                                    </p>
                                    <p className="mt-2 text-xs text-slate-400">
                                        All-time total: {(summary.allTimeTotalViews || 0).toLocaleString()}
                                    </p>
                                </div>
                            </div>

                            {/* Charts Row */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
                                {/* Primary Chart: Hourly (Today/Yesterday) or Daily Trend (7D/30D/All) */}
                                <div className="lg:col-span-2 bg-slate-800/30 border border-white/10 rounded-2xl p-5 h-[310px] flex flex-col">
                                    <div className="flex items-center justify-between mb-4 shrink-0">
                                        <div className="flex items-center gap-2">
                                            {isHourlyMode ? (
                                                <Clock size={18} className="text-emerald-400" />
                                            ) : (
                                                <Calendar size={18} className="text-purple-400" />
                                            )}
                                            <h3 className="font-bold text-sm sm:text-base">
                                                {range === 'today'
                                                    ? 'Hourly Views Today (IST)'
                                                    : range === 'yesterday'
                                                        ? 'Hourly Views Yesterday (IST)'
                                                        : `Daily Views Trend (${range === '7d' ? 'Last 7 Days' : 'Last 30 Days'})`}
                                            </h3>
                                        </div>
                                        <span className="text-xs text-slate-400 font-mono">
                                            {range === 'yesterday' ? data?.yesterdayKey : data?.todayKey}
                                        </span>
                                    </div>

                                    <div className="flex-1 w-full min-h-0 relative">
                                        {mounted ? (
                                            <ResponsiveContainer width="100%" height="100%">
                                                {isHourlyMode ? (
                                                    <BarChart data={data?.hourlyChart || []}>
                                                        <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                                                        <XAxis
                                                            dataKey="label"
                                                            stroke="#94a3b8"
                                                            fontSize={11}
                                                            tickLine={false}
                                                            interval={2}
                                                        />
                                                        <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} allowDecimals={false} />
                                                        <Tooltip
                                                            contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '10px', fontSize: '12px' }}
                                                            formatter={(value) => [`${value} views`, 'Views']}
                                                        />
                                                        <Bar dataKey="views" radius={[6, 6, 0, 0]}>
                                                            {(data?.hourlyChart || []).map((entry) => (
                                                                <Cell
                                                                    key={entry.hour}
                                                                    fill={entry.isCurrentHour ? '#10b981' : '#8b5cf6'}
                                                                />
                                                            ))}
                                                        </Bar>
                                                    </BarChart>
                                                ) : (
                                                    <AreaChart data={data?.dailyChart || []}>
                                                        <defs>
                                                            <linearGradient id="dailyViewsGrad" x1="0" y1="0" x2="0" y2="1">
                                                                <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.7} />
                                                                <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                                                            </linearGradient>
                                                        </defs>
                                                        <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                                                        <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} />
                                                        <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} allowDecimals={false} />
                                                        <Tooltip
                                                            contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '10px', fontSize: '12px' }}
                                                            formatter={(value) => [`${value} views`, 'Total Views']}
                                                        />
                                                        <Area
                                                            type="monotone"
                                                            dataKey="views"
                                                            stroke="#a78bfa"
                                                            strokeWidth={2}
                                                            fillOpacity={1}
                                                            fill="url(#dailyViewsGrad)"
                                                        />
                                                    </AreaChart>
                                                )}
                                            </ResponsiveContainer>
                                        ) : (
                                            <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm">
                                                Loading chart...
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Secondary Card: 7-Day Comparison (on Today/Yesterday) OR Category Breakdown */}
                                <div className="bg-slate-800/30 border border-white/10 rounded-2xl p-5 h-[310px] flex flex-col">
                                    <div className="flex items-center justify-between mb-4 shrink-0">
                                        <h3 className="font-bold text-sm sm:text-base">
                                            {isHourlyMode ? 'Last 7 Days Pulse' : 'Category Split (Top Ranked)'}
                                        </h3>
                                        <span className="text-xs text-slate-400">
                                            {isHourlyMode ? 'Daily Totals' : 'Views'}
                                        </span>
                                    </div>

                                    {isHourlyMode ? (
                                        <div className="flex-1 w-full min-h-0 relative">
                                            {mounted ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <BarChart data={data?.dailyChart || []}>
                                                        <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                                                        <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} />
                                                        <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} allowDecimals={false} />
                                                        <Tooltip
                                                            contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '10px', fontSize: '12px' }}
                                                            formatter={(value) => [`${value} views`, 'Views']}
                                                        />
                                                        <Bar dataKey="views" radius={[6, 6, 0, 0]}>
                                                            {(data?.dailyChart || []).map((entry) => (
                                                                <Cell
                                                                    key={entry.date}
                                                                    fill={entry.date === data?.todayKey ? '#10b981' : '#3b82f6'}
                                                                />
                                                            ))}
                                                        </Bar>
                                                    </BarChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm">
                                                    Loading chart...
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                                            {(data?.categoryBreakdown || []).length > 0 ? (
                                                data.categoryBreakdown.map((cat) => {
                                                    const maxCatViews = data.categoryBreakdown[0]?.views || 1;
                                                    const pct = Math.round((cat.views / maxCatViews) * 100);
                                                    return (
                                                        <div key={cat.category} className="space-y-1">
                                                            <div className="flex items-center justify-between text-xs">
                                                                <span className="font-medium text-slate-200 truncate">{cat.category}</span>
                                                                <span className="font-mono text-purple-300 shrink-0 ml-2">
                                                                    {cat.views.toLocaleString()} ({cat.articles})
                                                                </span>
                                                            </div>
                                                            <div className="w-full h-2 bg-slate-700/60 rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full bg-gradient-to-r from-purple-500 to-violet-400 rounded-full"
                                                                    style={{ width: `${pct}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            ) : (
                                                <p className="text-sm text-slate-500 text-center py-10">No category data yet</p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Ranked News Table */}
                            <div className="bg-slate-800/30 border border-white/10 rounded-2xl overflow-hidden">
                                <div className="p-4 sm:p-6 border-b border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    <div>
                                        <h2 className="text-lg sm:text-xl font-bold">
                                            {RANGE_HEADINGS[range] || '🔥 Top Ranked News'}
                                        </h2>
                                        <p className="text-xs text-slate-400 mt-1">
                                            Compare Today (आज), Yesterday (कल), and All-Time views side-by-side
                                        </p>
                                    </div>

                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                                        <div className="relative">
                                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                            <input
                                                type="text"
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                placeholder="Search headline..."
                                                className="w-full sm:w-52 pl-8 pr-3 py-2 bg-slate-900/70 border border-white/10 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                                            />
                                        </div>
                                        <select
                                            value={categoryFilter}
                                            onChange={(e) => setCategoryFilter(e.target.value)}
                                            className="px-3 py-2 bg-slate-900/70 border border-white/10 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-purple-500"
                                        >
                                            {availableCategories.map((cat) => (
                                                <option key={cat} value={cat}>
                                                    {cat === 'all' ? 'All Categories' : cat}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left">
                                        <thead className="bg-slate-800/50 text-slate-400 text-xs uppercase tracking-wider">
                                            <tr>
                                                <th className="p-4 w-12">#</th>
                                                <th className="p-4 min-w-[240px]">Headline</th>
                                                <th className="p-4 w-32">Category</th>
                                                <th className={`p-4 w-28 text-right ${range === 'today' ? 'text-emerald-300' : ''}`}>
                                                    Today {range === 'today' ? '▼' : ''}
                                                </th>
                                                <th className={`p-4 w-28 text-right ${range === 'yesterday' ? 'text-amber-300' : ''}`}>
                                                    Yesterday {range === 'yesterday' ? '▼' : ''}
                                                </th>
                                                {showRangeViewsCol && (
                                                    <th className="p-4 w-28 text-right text-purple-300">
                                                        {range.toUpperCase()} ▼
                                                    </th>
                                                )}
                                                <th className={`p-4 w-28 text-right ${range === 'all' ? 'text-purple-300' : ''}`}>
                                                    All-Time {range === 'all' ? '▼' : ''}
                                                </th>
                                                <th className="p-4 w-28 text-right">Published</th>
                                                <th className="p-4 w-14"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/5">
                                            {filteredArticles.map((article, index) => {
                                                const isPublishedToday = getISTDateFromISO(article.publishedAt || article.createdAt) === data?.todayKey;
                                                const dayDiff = article.todayViews - article.yesterdayViews;
                                                return (
                                                    <tr key={article.id} className="hover:bg-white/5 transition-colors group">
                                                        <td className="p-4 text-slate-400 font-mono font-bold">
                                                            {index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : index + 1}
                                                        </td>
                                                        <td className="p-4 font-medium text-white/90 group-hover:text-white">
                                                            <div className="flex items-center gap-2">
                                                                <span className="line-clamp-2 text-sm">{article.headline}</span>
                                                                {isPublishedToday && (
                                                                    <span className="shrink-0 px-2 py-0.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-full text-[10px] font-bold">
                                                                        TODAY
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="p-4">
                                                            <span className="px-2.5 py-1 bg-white/5 rounded-full text-xs text-slate-300 border border-white/5 whitespace-nowrap">
                                                                {article.category}
                                                            </span>
                                                        </td>
                                                        <td className="p-4 text-right font-mono">
                                                            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-sm font-bold ${
                                                                article.todayViews > 0
                                                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                                                                    : 'text-slate-500'
                                                            }`}>
                                                                {article.todayViews.toLocaleString()}
                                                            </span>
                                                        </td>
                                                        <td className="p-4 text-right font-mono text-sm">
                                                            <div className="flex flex-col items-end">
                                                                <span className={article.yesterdayViews > 0 ? 'text-slate-200 font-semibold' : 'text-slate-500'}>
                                                                    {article.yesterdayViews.toLocaleString()}
                                                                </span>
                                                                {(article.todayViews > 0 || article.yesterdayViews > 0) && dayDiff !== 0 && (
                                                                    <span className={`text-[10px] ${dayDiff > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                                        {dayDiff > 0 ? `+${dayDiff}` : dayDiff}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        {showRangeViewsCol && (
                                                            <td className="p-4 text-right font-bold text-purple-300 font-mono text-sm">
                                                                {article.rangeViews.toLocaleString()}
                                                            </td>
                                                        )}
                                                        <td className="p-4 text-right font-bold text-slate-200 font-mono text-sm">
                                                            {article.views.toLocaleString()}
                                                        </td>
                                                        <td className="p-4 text-right text-slate-400 text-xs whitespace-nowrap">
                                                            {formatPublishedIST(article.publishedAt || article.createdAt)}
                                                        </td>
                                                        <td className="p-4">
                                                            <a
                                                                href={`/article/${article.id}`}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="p-2 bg-white/5 hover:bg-white/10 rounded-lg inline-flex text-slate-400 hover:text-white transition-all"
                                                                title="Open Article"
                                                            >
                                                                <ExternalLink size={14} />
                                                            </a>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                            {filteredArticles.length === 0 && (
                                                <tr>
                                                    <td colSpan={showRangeViewsCol ? 9 : 8} className="p-10 text-center text-slate-400">
                                                        <Eye size={44} className="mx-auto mb-3 opacity-30" />
                                                        {topArticles.length === 0 ? (
                                                            <>
                                                                <p className="font-medium text-white/80">
                                                                    {range === 'today'
                                                                        ? 'No views recorded yet today (IST)'
                                                                        : `No views recorded for "${RANGE_OPTIONS.find(r => r.id === range)?.label}"`}
                                                                </p>
                                                                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                                                                    Daily per-article tracking updates in real time as readers open articles. Historical totals are always available in All Time.
                                                                </p>
                                                                {range !== 'all' && (
                                                                    <button
                                                                        onClick={() => setRange('all')}
                                                                        className="mt-4 px-4 py-2 bg-purple-600/30 hover:bg-purple-600/50 border border-purple-400/30 text-purple-200 rounded-xl text-xs font-semibold transition-all"
                                                                    >
                                                                        View All-Time Top News
                                                                    </button>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <p className="text-sm">No matching articles found for your search/filter.</p>
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
