import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import api from "../api";

const KIND_LABELS = {
  supplies: { label: "توريدات", icon: "📥", color: "bg-green-100 text-green-800" },
  batches: { label: "إذون صرف", icon: "📋", color: "bg-orange-100 text-orange-800" },
  expenses: { label: "مصروفات", icon: "💸", color: "bg-red-100 text-red-800" },
  stock: { label: "مخزون عيني", icon: "📦", color: "bg-blue-100 text-blue-800" },
};

const SUBTYPE_LABELS = {
  cashDonation: "تبرع نقدي",
  inKindDonation: "تبرع عيني",
  transferIn: "تحويل وارد",
  transferOut: "تحويل صادر",
  batchCash: "إذن صرف نقدي",
  batchInKind: "إذن صرف عيني",
  expense: "مصروف",
  medicalService: "خدمة طبية",
  prescription: "صرف دواء",
  stockIn: "دخول مخزون",
  stockOut: "خروج مخزون",
};

/* 🕐 جلب الوقت من الإنترنت (توقيت القاهرة) */
const WORLD_TIME_API = "https://worldtimeapi.org/api/timezone/Africa/Cairo";

let cachedCairoDate = null;
let cacheTime = 0;
const CACHE_TTL = 60 * 60 * 1000;

async function fetchCairoToday() {
  const now = Date.now();
  if (cachedCairoDate && now - cacheTime < CACHE_TTL) {
    return cachedCairoDate;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(WORLD_TIME_API, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    const dateStr = data.datetime.split("T")[0];

    cachedCairoDate = dateStr;
    cacheTime = now;
    return dateStr;
  } catch (e) {
    console.warn("⚠️ فشل جلب الوقت من الإنترنت — fallback:", e.message);
    return getFallbackCairoToday();
  }
}

function getFallbackCairoToday() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function getMovementLink(m) {
  switch (m.subType) {
    case "cashDonation":
    case "inKindDonation":
    case "transferIn":
    case "transferOut":
    case "stockIn":
      return m.boxId ? `/boxes/${m.boxId}/statement` : null;
    case "batchCash":
    case "batchInKind":
    case "stockOut":
      return m._id ? `/batches/${m._id}` : null;
    case "expense":
      return "/expenses";
    case "medicalService":
    case "prescription":
      return m.visitId ? `/visits/${m.visitId}` : "/visits";
    default:
      return null;
  }
}

/* ✏️ لينك التعديل — بيعتمد على subType */
function getEditLink(m) {
  switch (m.subType) {
    case "cashDonation":
    case "inKindDonation":
    case "stockIn":
      return `/donations/${m._id}/edit`;
    case "batchCash":
    case "batchInKind":
    case "stockOut":
      return `/batches/${m._id}/edit`;
    case "expense":
      return `/expenses/${m._id}/edit`;
    case "transferIn":
    case "transferOut":
      return `/transfers/${m._id}/edit`;
    case "medicalService":
      return `/medical-services/${m._id}/edit`;
    case "prescription":
      return m.visitId ? `/visits/${m.visitId}` : "/visits";
    default:
      return null;
  }
}

/* 🔗 بناء لينك الملف */
const API_BASE = (api.defaults?.baseURL || "").replace(/\/$/, "");
const ROOT_BASE = API_BASE.replace(/\/api$/, "");

const fileUrl = (rel) => {
  if (!rel) return "";
  if (/^https?:\/\//i.test(rel)) return rel;
  let clean = rel.startsWith("/") ? rel.slice(1) : rel;
  if (clean.startsWith("api/")) clean = clean.slice(4);
  return `${ROOT_BASE}/${clean}`;
};

/* ⚠️ رسالة تأكيد الحذف حسب النوع */
function getDeleteConfirmMessage(m) {
  const label = SUBTYPE_LABELS[m.subType] || "الحركة";
  switch (m.subType) {
    case "inKindDonation":
    case "stockIn":
      return `متأكد من حذف "${label}"؟\nسيتم خصم الكمية من رصيد المخزون في الخزنة.`;
    case "stockOut":
    case "batchInKind":
      return `متأكد من حذف "${label}"؟\nسيتم إرجاع الكمية إلى رصيد المخزون في الخزنة.`;
    case "batchCash":
    case "expense":
    case "transferOut":
    case "transferIn":
      return `متأكد من حذف "${label}"؟\nلا يمكن التراجع.`;
    default:
      return `متأكد من حذف "${label}"؟`;
  }
}

export default function Movements() {
  const nav = useNavigate();
  const location = useLocation();

  const [timeLoading, setTimeLoading] = useState(true);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [boxes, setBoxes] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [kind, setKind] = useState("all");
  const [box, setBox] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");

  /* 🗑️ حالة الحذف */
  const [deletingId, setDeletingId] = useState(null);
  const [deleteErr, setDeleteErr] = useState("");

  /* 🕐 تحميل التاريخ الحالي */
  useEffect(() => {
    let mounted = true;
    (async () => {
      setTimeLoading(true);
      const cairoDate = await fetchCairoToday();
      if (mounted) {
        setFrom(cairoDate);
        setTo(cairoDate);
        setTimeLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  /* 📥 دالة تحميل البيانات */
  const load = () => {
    if (!from || !to) return;

    setLoading(true);
    const p = new URLSearchParams();
    if (kind && kind !== "all") p.append("kind", kind);
    if (box) p.append("box", box);
    if (from) p.append("from", from);
    if (to) p.append("to", to);
    if (search) p.append("search", search);

    api
      .get(`/movements?${p.toString()}`, {
        headers: { "Cache-Control": "no-cache" },
      })
      .then((r) => {
        setData(r.data);
        setLastUpdated(new Date());
      })
      .finally(() => setLoading(false));
  };

  /* تحميل قائمة الخزائن */
  useEffect(() => {
    api
      .get("/boxes")
      .then((r) => setBoxes(r.data))
      .catch(() => {});
  }, []);

  /* 🔄 إعادة التحميل التلقائي عند تغيير الفلاتر */
  useEffect(() => {
    if (!from || !to || timeLoading) return;

    const timer = setTimeout(load, 400);
    return () => clearTimeout(timer);
    /* eslint-disable-next-line */
  }, [kind, box, from, to, search, timeLoading]);

  /* ============================================================
     🔄 إعادة التحميل عند الرجوع للتاب (focus / visibilitychange)
     ============================================================ */
  useEffect(() => {
    const refresh = () => {
      if (from && to && !timeLoading) load();
    };

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refresh();
    });

    return () => {
      window.removeEventListener("focus", refresh);
    };
    /* eslint-disable-next-line */
  }, [from, to, timeLoading]);

  /* ============================================================
     🔄 إعادة التحميل عند تغيير الـ route (العودة من صفحة تانية)
     ============================================================ */
  useEffect(() => {
    if (!from || !to || timeLoading) return;
    if (location.pathname === "/movements") load();
    /* eslint-disable-next-line */
  }, [location.pathname, from, to, timeLoading]);

  /* ============================================================
     🔄 إعادة التحميل التلقائي كل 60 ثانية
     ============================================================ */
  useEffect(() => {
    if (!from || !to || timeLoading) return;
    const interval = setInterval(load, 60000);
    return () => clearInterval(interval);
    /* eslint-disable-next-line */
  }, [from, to, timeLoading]);

  const clearFilters = async () => {
    const t = await fetchCairoToday();
    setKind("all");
    setBox("");
    setFrom(t);
    setTo(t);
    setSearch("");
    setTimeout(load, 0);
  };

  const setToday = async () => {
    const t = await fetchCairoToday();
    setFrom(t);
    setTo(t);
    setTimeout(load, 0);
  };

  /* ============================================================
     🗑️ دالة الحذف
     ============================================================ */
  const handleDelete = async (m) => {
    if (!m.canDelete || !m.deleteEndpoint) return;
    if (!window.confirm(getDeleteConfirmMessage(m))) return;

    setDeleteErr("");
    setDeletingId(m._id);
    try {
      await api.delete(m.deleteEndpoint);
      await load();
    } catch (e) {
      setDeleteErr(
        e.response?.data?.message || "فشل حذف الحركة. حاول مرة أخرى."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const stats = data?.stats || {};

  const movements = useMemo(() => {
    if (!data) return [];
    if (kind === "all") return data.movements || [];
    if (kind === "supplies") return data.supplies || [];
    if (kind === "batches") return data.batches || [];
    if (kind === "expenses") return data.expenses || [];
    if (kind === "stock") return data.stock || [];
    return [];
  }, [data, kind]);

  const counts = {
    all: stats.totalMovements || 0,
    supplies: stats.suppliesCount || 0,
    batches: stats.batchesCount || 0,
    expenses: stats.expensesCount || 0,
    stock: stats.stockCount || 0,
  };

  if (timeLoading) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="text-center py-16">
          <div className="inline-block w-10 h-10 border-4 border-brand-green-200 border-t-brand-green-700 rounded-full animate-spin" />
          <p className="mt-3 text-sm text-gray-500">
            جاري جلب التوقيت من الإنترنت...
          </p>
        </div>
      </div>
    );
  }

  const isCaseSearch = search && data?.appliedFilter?.matchedCasesCount > 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            to="/"
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← رجوع للداش بورد
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            الحركات العامة
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            كل التوريدات والصرف وحركة المخزون في النظام
          </p>
          {lastUpdated && (
            <p className="text-xs text-gray-400 mt-0.5">
              آخر تحديث: {lastUpdated.toLocaleTimeString("ar-EG")}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={setToday}
            className="px-4 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 shadow-sm"
          >
            📅 اليوم
          </button>
          <button
            onClick={load}
            className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            🔄 تحديث
          </button>
        </div>
      </div>

      {/* إحصائيات */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat
          label="إجمالي التوريدات (نقدي)"
          value={`${Number(stats.totalIn || 0).toLocaleString()} ج`}
          accent="green"
        />
        <Stat
          label="إجمالي إذون الصرف (نقدي)"
          value={`${Number(
            data?.batches?.reduce((s, m) => s + (m.out || 0), 0) || 0
          ).toLocaleString()} ج`}
          accent="yellow"
        />
        <Stat
          label="إجمالي المصروفات (نقدي)"
          value={`${Number(
            data?.expenses?.reduce((s, m) => s + (m.out || 0), 0) || 0
          ).toLocaleString()} ج`}
          accent="yellow"
        />
        <Stat
          label="إجمالي الخارج (نقدي)"
          value={`${Number(stats.totalOut || 0).toLocaleString()} ج`}
          accent="green"
        />
      </div>

      {/* فلاتر */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <h2 className="text-lg font-bold text-brand-green-900">
          فلترة الحركات
        </h2>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setKind("all")}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
              kind === "all"
                ? "bg-brand-green-700 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            📊 كل الحركات ({counts.all})
          </button>
          {Object.entries(KIND_LABELS).map(([k, v]) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
                kind === k
                  ? "bg-brand-green-700 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {v.icon} {v.label} ({counts[k]})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              من تاريخ
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              الخزنة
            </label>
            <select
              value={box}
              onChange={(e) => setBox(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">كل الخزائن</option>
              {boxes.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              بحث
            </label>
            <input
              type="text"
              placeholder="اسم حالة / تليفون / بطاقة / وصف"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
            {isCaseSearch && (
              <p className="mt-1 text-xs text-blue-700 font-bold">
                ✓ فيه {data.appliedFilter.matchedCasesCount} حالة مطابقة
                {data.appliedFilter.matchedBatchesCount > 0 && (
                  <>
                    {" "}
                    — {data.appliedFilter.matchedBatchesCount} إذن مرتبط
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={load}
            className="px-4 py-2 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800"
          >
            تطبيق
          </button>
          <button
            onClick={clearFilters}
            className="px-4 py-2 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            مسح
          </button>
        </div>
      </div>

      {/* ⚠️ رسالة خطأ الحذف */}
      {deleteErr && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 flex items-start justify-between gap-2">
          <span>⚠️ {deleteErr}</span>
          <button
            onClick={() => setDeleteErr("")}
            className="text-red-600 hover:text-red-800 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {/* جدول الحركات */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : movements.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد حركات في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-bold text-brand-green-900">
              {kind === "all" ? "كل الحركات" : KIND_LABELS[kind]?.label} (
              {movements.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1200px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="text-right font-bold px-4 py-3">التاريخ</th>
                  <th className="text-right font-bold px-4 py-3">النوع</th>
                  <th className="text-right font-bold px-4 py-3">الخزنة</th>
                  <th className="text-right font-bold px-4 py-3">الحالة</th>
                  <th className="text-right font-bold px-4 py-3">الوصف</th>
                  <th className="text-right font-bold px-4 py-3">داخل</th>
                  <th className="text-right font-bold px-4 py-3">خارج</th>
                  <th className="text-right font-bold px-4 py-3">ملاحظات</th>
                  <th className="text-right font-bold px-4 py-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => {
                  const k = KIND_LABELS[m.kind] || {};
                  const link = getMovementLink(m);
                  const editLink = getEditLink(m);
                  const isDeleting = deletingId === m._id;

                  return (
                    <tr
                      key={`${m.kind}-${m._id}-${m.subType}`}
                      className={`border-t hover:bg-gray-50 ${
                        isDeleting ? "opacity-50" : ""
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-600">
                        <div>{m.date || "—"}</div>
                        {m.dateTime && (
                          <div className="text-[10px] text-gray-400">
                            {m.dateTime.split(" ")[1] || ""}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded text-xs font-bold ${k.color}`}
                        >
                          {k.icon} {SUBTYPE_LABELS[m.subType] || k.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-brand-green-900">
                        {m.box}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {m.caseName ? (
                          <Link
                            to={`/cases/${m.caseId}`}
                            className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold hover:underline"
                            title={m.casePhone || m.caseNationalId || ""}
                          >
                            {m.caseName}
                          </Link>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {m.description}
                      </td>
                      <td className="px-4 py-3 font-bold text-brand-green-700 whitespace-nowrap">
                        {m.in
                          ? `${Number(m.in).toLocaleString()} ${m.unit || ""}`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-bold text-red-600 whitespace-nowrap">
                        {m.out
                          ? `${Number(m.out).toLocaleString()} ${m.unit || ""}`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 max-w-xs truncate">
                        {m.note || "—"}
                      </td>

                      {/* إجراءات */}
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          {link && (
                            <Link
                              to={link}
                              className="inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-brand-green-50 text-brand-green-900 hover:bg-brand-green-100 whitespace-nowrap"
                            >
                              👁️ تفاصيل
                            </Link>
                          )}

                          {editLink && (
                            <Link
                              to={editLink}
                              className="inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                            >
                              ✏️ تعديل
                            </Link>
                          )}

                          {m.canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(m)}
                              disabled={isDeleting}
                              className="inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-red-50 text-red-700 hover:bg-red-100 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {isDeleting ? "⏳ جاري..." : "🗑️ حذف"}
                            </button>
                          )}

                          {m.attachments?.length > 0 && (
                            <div className="flex flex-col gap-0.5 mt-1">
                              {m.attachments.slice(0, 2).map((a, i) => (
                                <a
                                  key={i}
                                  href={fileUrl(a)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[10px] text-brand-green-700 hover:underline font-bold"
                                >
                                  📎 مرفق {i + 1}
                                </a>
                              ))}
                              {m.attachments.length > 2 && (
                                <span className="text-[10px] text-gray-500">
                                  +{m.attachments.length - 2} ملف
                                </span>
                              )}
                            </div>
                          )}

                          {!link &&
                            !editLink &&
                            !m.canDelete &&
                            !m.attachments?.length && (
                              <span className="text-xs text-gray-400">—</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* أرصدة المنتجات الحالية */}
      {data?.boxStocks?.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100">
            <h2 className="font-bold text-brand-green-900">
              📦 أرصدة المنتجات الحالية
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[500px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="text-right font-bold px-4 py-3">الخزنة</th>
                  <th className="text-right font-bold px-4 py-3">المنتج</th>
                  <th className="text-right font-bold px-4 py-3">الرصيد</th>
                </tr>
              </thead>
              <tbody>
                {data.boxStocks.map((s, i) => (
                  <tr key={i} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-3 font-bold text-brand-green-900">
                      {s.box}
                    </td>
                    <td className="px-4 py-3">{s.product}</td>
                    <td className="px-4 py-3 font-bold text-brand-green-700">
                      {Number(s.quantity).toLocaleString()} {s.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, accent = "green" }) {
  const styles =
    accent === "yellow"
      ? "bg-gradient-to-br from-brand-yellow-400 to-brand-yellow-500 text-brand-green-900"
      : "bg-gradient-to-br from-brand-green-700 to-brand-green-900 text-white";

  return (
    <div className={`rounded-2xl p-4 shadow-sm ${styles}`}>
      <p className="text-xs opacity-80 font-medium">{label}</p>
      <p className="mt-1 text-lg font-extrabold break-words">{value}</p>
    </div>
  );
}