import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

/* ===================== أدوات مساعدة ===================== */
const fmt = (n) => Math.round(n || 0).toLocaleString("en-US");
const money = (n) => `${fmt(n)} ج`;
const pct = (n) => `${(Number.isFinite(n) ? n : 0).toFixed(1)}%`;

const PALETTE = [
  "#166534",
  "#facc15",
  "#0f766e",
  "#ca8a04",
  "#65a30d",
  "#0e7490",
  "#a16207",
];

const OUT_CATEGORIES = [
  { key: "batchesOut", label: "إذون صرف جماعي", color: "#166534" },
  { key: "medicalServicesOut", label: "خدمات طبية", color: "#0f766e" },
  { key: "prescriptionsOut", label: "روشتات مصروفة", color: "#ca8a04" },
  { key: "expensesOut", label: "مصروفات", color: "#dc2626" },
];

const boxSpent = (b) =>
  (b.batchesOut || 0) +
  (b.medicalServicesOut || 0) +
  (b.prescriptionsOut || 0) +
  (b.expensesOut || 0);

const boxFunds = (b) =>
  (b.openingBalance || 0) + (b.donationsTotal || 0) + (b.transfersIn || 0);

function boxHealth(b) {
  const balance = b.currentBalance || 0;
  const funds = boxFunds(b);
  const ratio = funds > 0 ? (boxSpent(b) / funds) * 100 : 0;
  if (balance <= 0)
    return { label: "رصيد نافد", tone: "red", ratio };
  if (ratio >= 80)
    return { label: "رصيد منخفض", tone: "amber", ratio };
  return { label: "وضع جيد", tone: "green", ratio };
}

const TONES = {
  red: "bg-red-50 text-red-700 ring-red-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

const BAR_TONES = {
  red: "bg-red-500",
  amber: "bg-amber-400",
  green: "bg-emerald-600",
};

/* ===================== الصفحة الرئيسية ===================== */
export default function Dashboard() {
  const { hasPermission } = useAuth();
  const [boxes, setBoxes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("balance");
  const [filter, setFilter] = useState("all");

  const load = () => {
    setLoading(true);
    setError("");
    api
      .get("/boxes")
      .then((r) => {
        setBoxes(r.data || []);
        setUpdatedAt(new Date());
      })
      .catch(() => setError("تعذر تحميل البيانات، حاول مرة أخرى"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const canCreateBox = hasPermission("boxes.edit");
  const canViewStatement = hasPermission("boxes.statement");

  /* ----- المؤشرات ----- */
  const stats = useMemo(() => {
    const sum = (k) => boxes.reduce((s, b) => s + (b[k] || 0), 0);
    const balance = sum("currentBalance");
    const opening = sum("openingBalance");
    const donations = sum("donationsTotal");
    const batches = sum("batchesOut");
    const medical = sum("medicalServicesOut");
    const prescriptions = sum("prescriptionsOut");
    const expenses = sum("expensesOut");
    const totalOut = batches + medical + prescriptions + expenses;
    const totalFunds = opening + donations;
    const net = donations - totalOut;
    const spendRate = totalFunds > 0 ? (totalOut / totalFunds) * 100 : 0;
    const expenseShare = totalOut > 0 ? (expenses / totalOut) * 100 : 0;

    const withHealth = boxes.map((b) => ({ ...b, health: boxHealth(b) }));
    const critical = withHealth.filter((b) => b.health.tone === "red");
    const low = withHealth.filter((b) => b.health.tone === "amber");
    const topBox = [...boxes].sort(
      (a, b) => (b.currentBalance || 0) - (a.currentBalance || 0)
    )[0];
    const topDonor = [...boxes].sort(
      (a, b) => (b.donationsTotal || 0) - (a.donationsTotal || 0)
    )[0];

    return {
      balance,
      opening,
      donations,
      totalOut,
      net,
      spendRate,
      expenseShare,
      critical,
      low,
      topBox,
      topDonor,
      categories: OUT_CATEGORIES.map((c) => ({ ...c, value: sum(c.key) })),
    };
  }, [boxes]);

  /* ----- قائمة الخزائن بعد الفلترة والترتيب ----- */
  const visibleBoxes = useMemo(() => {
    let list = boxes.map((b) => ({ ...b, health: boxHealth(b) }));
    if (query.trim())
      list = list.filter((b) =>
        (b.name || "").toLowerCase().includes(query.trim().toLowerCase())
      );
    if (filter !== "all") list = list.filter((b) => b.health.tone === filter);
    const sorters = {
      balance: (a, b) => (b.currentBalance || 0) - (a.currentBalance || 0),
      donations: (a, b) => (b.donationsTotal || 0) - (a.donationsTotal || 0),
      spent: (a, b) => boxSpent(b) - boxSpent(a),
      name: (a, b) => (a.name || "").localeCompare(b.name || "", "ar"),
    };
    return list.sort(sorters[sortBy]);
  }, [boxes, query, sortBy, filter]);

  const alerts = [...stats.critical, ...stats.low];

  return (
    <div className="space-y-6" dir="rtl">
      {/* ===== الهيدر ===== */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-brand-green-900 via-brand-green-800 to-brand-green-700 p-6 sm:p-8 text-white shadow-lg">
        <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-brand-yellow-400/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 right-1/3 h-48 w-48 rounded-full bg-white/10 blur-2xl" />

        <div className="relative flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-brand-yellow-300 tracking-wide">
              لوحة تحكم الإدارة
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold">
              الداش بورد
            </h1>
            <p className="mt-1 text-sm text-white/70">
              نظرة شاملة على الخزائن والتبرعات والمصروفات
              {updatedAt && (
                <span className="mr-2 text-white/50">
                  • آخر تحديث{" "}
                  {updatedAt.toLocaleTimeString("ar-EG", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-6">
            <div>
              <p className="text-xs text-white/70">إجمالي السيولة الحالية</p>
              <p className="text-3xl sm:text-4xl font-extrabold leading-tight">
                {loading ? "—" : fmt(stats.balance)}
                <span className="text-lg font-bold text-brand-yellow-300 mr-1">
                  ج
                </span>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={load}
                disabled={loading}
                className="px-4 py-2.5 rounded-xl font-bold text-white bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur transition disabled:opacity-60"
              >
                <span className={loading ? "inline-block animate-spin" : ""}>
                  🔄
                </span>{" "}
                تحديث
              </button>
              {canCreateBox && (
                <Link
                  to="/boxes/new"
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow"
                >
                  + خزنة جديدة
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button onClick={load} className="font-bold underline">
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* ===== كروت المؤشرات ===== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon="💰"
          label="إجمالي أرصدة الخزائن"
          value={money(stats.balance)}
          hint={`رصيد افتتاحي ${money(stats.opening)}`}
          accent="green"
          loading={loading}
        />
        <KpiCard
          icon="🤲"
          label="إجمالي التبرعات"
          value={money(stats.donations)}
          hint={
            stats.topDonor
              ? `الأعلى: ${stats.topDonor.name}`
              : "لا توجد تبرعات"
          }
          accent="yellow"
          loading={loading}
        />
        <KpiCard
          icon="📤"
          label="إجمالي المنصرف"
          value={money(stats.totalOut)}
          hint={`معدل الصرف ${pct(stats.spendRate)} من الأموال المتاحة`}
          accent="red"
          loading={loading}
        />
        <KpiCard
          icon={stats.net >= 0 ? "📈" : "📉"}
          label="صافي الحركة (تبرعات − منصرف)"
          value={`${stats.net >= 0 ? "+" : "−"}${money(Math.abs(stats.net))}`}
          hint={stats.net >= 0 ? "فائض في الفترة" : "عجز في الفترة"}
          accent={stats.net >= 0 ? "green" : "red"}
          loading={loading}
        />
      </div>

      {/* ===== مؤشرات سريعة ===== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MiniStat
          label="عدد الخزائن"
          value={boxes.length}
          tone="slate"
          loading={loading}
        />
        <MiniStat
          label="خزائن بحالة جيدة"
          value={boxes.length - alerts.length}
          tone="green"
          loading={loading}
        />
        <MiniStat
          label="رصيد منخفض"
          value={stats.low.length}
          tone="amber"
          loading={loading}
        />
        <MiniStat
          label="رصيد نافد"
          value={stats.critical.length}
          tone="red"
          loading={loading}
        />
      </div>

      {/* ===== الرسوم والتحليلات ===== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* توزيع الأرصدة */}
        <Panel title="توزيع الأرصدة على الخزائن" subtitle="حصة كل خزنة من السيولة">
          {loading ? (
            <SkeletonBlock h="h-56" />
          ) : (
            <BalanceDonut boxes={boxes} total={stats.balance} />
          )}
        </Panel>

        {/* تفصيل المصروفات */}
        <Panel title="تفصيل المصروفات" subtitle="أين تذهب الأموال؟">
          {loading ? (
            <SkeletonBlock h="h-56" />
          ) : stats.totalOut === 0 ? (
            <EmptyHint text="لا توجد مصروفات مسجلة" />
          ) : (
            <OutflowBreakdown categories={stats.categories} total={stats.totalOut} />
          )}
        </Panel>

        {/* تنبيهات */}
        <Panel
          title="تنبيهات تحتاج انتباهك"
          subtitle={`${alerts.length} تنبيه`}
          badge={alerts.length > 0 ? alerts.length : null}
        >
          {loading ? (
            <SkeletonBlock h="h-56" />
          ) : alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="h-14 w-14 rounded-full bg-emerald-50 flex items-center justify-center text-2xl">
                ✅
              </div>
              <p className="mt-3 font-bold text-brand-green-900">
                كل الخزائن بحالة جيدة
              </p>
              <p className="text-xs text-gray-500 mt-1">
                لا توجد خزائن منخفضة أو نافدة الرصيد
              </p>
            </div>
          ) : (
            <ul className="space-y-2 max-h-64 overflow-y-auto pl-1">
              {alerts.map((b) => (
                <li
                  key={b._id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-gray-800">
                      {b.name}
                    </p>
                    <p className="text-xs text-gray-500">
                      الرصيد {money(b.currentBalance)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${TONES[b.health.tone]}`}
                  >
                    {b.health.label}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* ===== قائمة الخزائن ===== */}
      <div>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-extrabold text-brand-green-900">
              الخزائن
            </h2>
            <span className="rounded-full bg-brand-green-50 px-2.5 py-0.5 text-xs font-bold text-brand-green-800">
              {visibleBoxes.length} / {boxes.length}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
                🔍
              </span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث باسم الخزنة..."
                className="w-full sm:w-56 rounded-xl border border-gray-200 bg-white py-2 pr-9 pl-3 text-sm outline-none focus:border-brand-green-700 focus:ring-2 focus:ring-brand-green-100"
              />
            </div>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-green-700"
            >
              <option value="all">كل الحالات</option>
              <option value="green">وضع جيد</option>
              <option value="amber">رصيد منخفض</option>
              <option value="red">رصيد نافد</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-green-700"
            >
              <option value="balance">ترتيب: الأعلى رصيدًا</option>
              <option value="donations">ترتيب: الأعلى تبرعات</option>
              <option value="spent">ترتيب: الأعلى صرفًا</option>
              <option value="name">ترتيب: الاسم</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <SkeletonBlock key={i} h="h-72" />
            ))}
          </div>
        ) : boxes.length === 0 ? (
          <div className="bg-white border border-dashed border-gray-300 rounded-2xl py-16 text-center">
            <div className="text-4xl mb-3">🗄️</div>
            <p className="text-gray-500 mb-4">لا توجد خزائن بعد</p>
            {canCreateBox && (
              <Link
                to="/boxes/new"
                className="inline-block px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition"
              >
                أنشئ أول خزنة
              </Link>
            )}
          </div>
        ) : visibleBoxes.length === 0 ? (
          <div className="bg-white border border-dashed border-gray-300 rounded-2xl py-12 text-center text-gray-500">
            لا توجد نتائج مطابقة للبحث
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleBoxes.map((b) => (
              <BoxCard
                key={b._id}
                box={b}
                canViewStatement={canViewStatement}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ===================== كارت الخزنة ===================== */
function BoxCard({ box: b, canViewStatement }) {
  const h = b.health;
  const rows = [
    { label: "رصيد افتتاحي", value: b.openingBalance, sign: "", cls: "text-gray-800", always: true },
    { label: "تبرعات", value: b.donationsTotal, sign: "+", cls: "text-emerald-700", always: true },
    { label: "تحويلات واردة", value: b.transfersIn, sign: "+", cls: "text-amber-600" },
    { label: "تحويلات صادرة", value: b.transfersOut, sign: "−", cls: "text-red-600" },
    { label: "إذون صرف جماعي", value: b.batchesOut, sign: "−", cls: "text-red-600" },
    { label: "خدمات طبية", value: b.medicalServicesOut, sign: "−", cls: "text-red-600" },
    { label: "روشتات مصروفة", value: b.prescriptionsOut, sign: "−", cls: "text-red-600" },
    { label: "مصروفات", value: b.expensesOut, sign: "−", cls: "text-red-600" },
  ].filter((r) => r.always || (r.value || 0) > 0);

  const barWidth = Math.min(100, Math.max(0, h.ratio));

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className={`h-1.5 ${BAR_TONES[h.tone]}`} />

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="truncate text-base font-extrabold text-brand-green-900">
            {b.name}
          </h3>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${TONES[h.tone]}`}
          >
            {h.label}
          </span>
        </div>

        {/* شريط نسبة الصرف */}
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-[11px] text-gray-500">
            <span>نسبة الصرف من الأموال المتاحة</span>
            <span className="font-bold text-gray-700">{pct(h.ratio)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full transition-all duration-700 ${BAR_TONES[h.tone]}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
        </div>

        <div className="mt-4 space-y-1.5 text-sm text-gray-600">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between">
              <span>{r.label}</span>
              <span className={`font-semibold ${r.cls}`}>
                {r.sign}
                {fmt(r.value)} ج
              </span>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-end justify-between border-t border-gray-100 pt-4">
          <span className="text-xs text-gray-500">الرصيد الحالي</span>
          <span
            className={`text-xl font-extrabold ${
              (b.currentBalance || 0) <= 0 ? "text-red-600" : "text-brand-green-900"
            }`}
          >
            {money(b.currentBalance)}
          </span>
        </div>

        {canViewStatement && (
          <Link
            to={`/boxes/${b._id}/statement`}
            className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-brand-green-50 py-2.5 text-sm font-bold text-brand-green-900 transition hover:bg-brand-green-100"
          >
            كشف حساب ←
          </Link>
        )}
      </div>
    </div>
  );
}

/* ===================== كروت المؤشرات ===================== */
function KpiCard({ icon, label, value, hint, accent = "green", loading }) {
  const styles = {
    green: {
      wrap: "from-brand-green-700 to-brand-green-900 text-white",
      hint: "text-white/70",
      icon: "bg-white/15",
    },
    yellow: {
      wrap: "from-brand-yellow-400 to-brand-yellow-500 text-brand-green-900",
      hint: "text-brand-green-900/70",
      icon: "bg-white/40",
    },
    red: {
      wrap: "from-rose-600 to-red-700 text-white",
      hint: "text-white/75",
      icon: "bg-white/15",
    },
  }[accent];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 shadow-sm ${styles.wrap}`}
    >
      <div className="pointer-events-none absolute -left-6 -bottom-6 h-24 w-24 rounded-full bg-white/10" />
      <div className="relative flex items-start justify-between">
        <p className="text-xs font-semibold opacity-90">{label}</p>
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg ${styles.icon}`}
        >
          {icon}
        </span>
      </div>
      {loading ? (
        <div className="mt-3 h-8 w-32 animate-pulse rounded bg-white/25" />
      ) : (
        <p className="relative mt-3 text-2xl font-extrabold leading-tight">
          {value}
        </p>
      )}
      <p className={`relative mt-1.5 text-xs ${styles.hint}`}>{hint}</p>
    </div>
  );
}

function MiniStat({ label, value, tone, loading }) {
  const tones = {
    slate: "text-brand-green-900 bg-white",
    green: "text-emerald-700 bg-emerald-50/60",
    amber: "text-amber-700 bg-amber-50/60",
    red: "text-red-700 bg-red-50/60",
  };
  return (
    <div
      className={`rounded-2xl border border-gray-100 p-4 shadow-sm ${tones[tone]}`}
    >
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-extrabold">{loading ? "—" : value}</p>
    </div>
  );
}

/* ===================== لوحة (Panel) ===================== */
function Panel({ title, subtitle, badge, children }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <h3 className="font-extrabold text-brand-green-900">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        {badge != null && (
          <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-500 px-2 text-xs font-bold text-white">
            {badge}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/* ===================== رسم دائري لتوزيع الأرصدة ===================== */
function BalanceDonut({ boxes, total }) {
  const positive = boxes
    .filter((b) => (b.currentBalance || 0) > 0)
    .sort((a, b) => b.currentBalance - a.currentBalance);

  if (positive.length === 0 || total <= 0)
    return <EmptyHint text="لا توجد أرصدة موجبة لعرضها" />;

  const top = positive.slice(0, 5);
  const restSum = positive.slice(5).reduce((s, b) => s + b.currentBalance, 0);
  const segments = [
    ...top.map((b) => ({ name: b.name, value: b.currentBalance })),
    ...(restSum > 0 ? [{ name: "أخرى", value: restSum }] : []),
  ];

  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative h-44 w-44">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="#f3f4f6" strokeWidth="12" />
          {segments.map((s, i) => {
            const len = (s.value / total) * C;
            const el = (
              <circle
                key={s.name + i}
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke={PALETTE[i % PALETTE.length]}
                strokeWidth="12"
                strokeDasharray={`${Math.max(len - 0.8, 0)} ${C - Math.max(len - 0.8, 0)}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-gray-500">الإجمالي</span>
          <span className="text-lg font-extrabold text-brand-green-900">
            {fmt(total)}
          </span>
          <span className="text-[11px] text-gray-400">جنيه</span>
        </div>
      </div>

      <ul className="w-full space-y-2">
        {segments.map((s, i) => (
          <li key={s.name + i} className="flex items-center justify-between text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: PALETTE[i % PALETTE.length] }}
              />
              <span className="truncate text-gray-700">{s.name}</span>
            </span>
            <span className="shrink-0 font-bold text-gray-800">
              {pct((s.value / total) * 100)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ===================== تفصيل المصروفات ===================== */
function OutflowBreakdown({ categories, total }) {
  return (
    <div className="space-y-5">
      {/* شريط مجمّع */}
      <div className="flex h-4 overflow-hidden rounded-full bg-gray-100">
        {categories.map(
          (c) =>
            c.value > 0 && (
              <div
                key={c.key}
                title={`${c.label}: ${money(c.value)}`}
                style={{ width: `${(c.value / total) * 100}%`, background: c.color }}
                className="h-full transition-all duration-700"
              />
            )
        )}
      </div>

      <ul className="space-y-3">
        {categories.map((c) => {
          const share = total > 0 ? (c.value / total) * 100 : 0;
          return (
            <li key={c.key}>
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-gray-700">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: c.color }}
                  />
                  {c.label}
                </span>
                <span className="font-bold text-gray-800">{money(c.value)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${share}%`, background: c.color }}
                  />
                </div>
                <span className="w-12 text-left text-[11px] text-gray-500">
                  {pct(share)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ===================== عناصر مساعدة ===================== */
function SkeletonBlock({ h = "h-32" }) {
  return <div className={`${h} animate-pulse rounded-2xl bg-gray-100`} />;
}

function EmptyHint({ text }) {
  return (
    <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-gray-200 text-sm text-gray-400">
      {text}
    </div>
  );
}
