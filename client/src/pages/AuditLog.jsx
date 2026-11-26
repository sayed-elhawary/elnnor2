import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

const ACTION_LABELS = {
  create: { label: "إضافة", color: "bg-green-100 text-green-800", icon: "➕" },
  update: { label: "تعديل", color: "bg-yellow-100 text-yellow-800", icon: "✏️" },
  delete: { label: "حذف", color: "bg-red-100 text-red-800", icon: "🗑️" },
  login: { label: "دخول", color: "bg-blue-100 text-blue-800", icon: "🔑" },
  logout: { label: "خروج", color: "bg-gray-100 text-gray-800", icon: "🚪" },
};

const ENTITY_LABELS = {
  Case: "الحالات",
  Donation: "التبرعات النقدية",
  InKindDonation: "التبرعات العينية",
  Donor: "المتبرعين",
  Box: "الخزائن",
  BoxStock: "مخزون الخزائن",
  Transfer: "التحويلات",
  Batch: "إذون الصرف",
  Distribution: "توزيعات الإذن",
  Visit: "الكشوف",
  Doctor: "الدكاترة",
  Pharmacy: "الصيدليات",
  User: "المستخدمين",
  MedicalService: "الخدمات الطبية",
  Prescription: "الروشتات",
  Appointment: "الحجوزات",
  Expense: "المصروفات",
  /* ✅ جديد */
  Area: "المناطق",
  Product: "المنتجات",
  Conversion: "تحويلات المخزون",
};

const SOURCE_LABELS = {
  employee: { label: "موظف", color: "bg-brand-green-100 text-brand-green-800" },
  external: { label: "خارجي", color: "bg-purple-100 text-purple-800" },
  system: { label: "تلقائي", color: "bg-gray-100 text-gray-800" },
};

/* تنسيق أي حقل لعرضه كنص */
function formatValue(v) {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "نعم" : "لا";
  if (typeof v === "number") return v.toLocaleString("ar-EG");
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(formatValue).join("، ");
  if (typeof v === "object") {
    return Object.entries(v)
      .map(([k, val]) => `${k}: ${formatValue(val)}`)
      .join(" • ");
  }
  return String(v);
}

/* عرض الـ before/after */
function DiffPreview({ before, after }) {
  if (!before && !after) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2 text-xs">
      {before && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-2">
          <p className="font-bold text-red-700 mb-1">قبل:</p>
          <div className="space-y-0.5 text-red-800">
            {Object.entries(before).map(([k, v]) => (
              <div key={k}>
                <span className="font-bold">{k}:</span> {formatValue(v)}
              </div>
            ))}
          </div>
        </div>
      )}
      {after && (
        <div className="rounded-lg bg-green-50 border border-green-200 p-2">
          <p className="font-bold text-green-700 mb-1">بعد:</p>
          <div className="space-y-0.5 text-green-800">
            {Object.entries(after).map(([k, v]) => (
              <div key={k}>
                <span className="font-bold">{k}:</span> {formatValue(v)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AuditLog() {
  const [data, setData] = useState({ logs: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);

  const [filters, setFilters] = useState({
    from: new Date().toISOString().split("T")[0],
    to: new Date().toISOString().split("T")[0],
    action: "",
    entity: "",
    source: "",
    search: "",
  });

  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v) p.append(k, v);
    });

    api
      .get(`/audit?${p}`, { headers: { "Cache-Control": "no-cache" } })
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const resetFilters = () => {
    const today = new Date().toISOString().split("T")[0];
    setFilters({
      from: today,
      to: today,
      action: "",
      entity: "",
      source: "",
      search: "",
    });
  };

  const logs = data.logs || [];
  const stats = data.stats || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            to="/"
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← رجوع
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            صفحة المراقبة
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            سجل كل الحركات في النظام
          </p>
        </div>
        <button
          onClick={load}
          className="px-4 py-2 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
        >
          🔄 تحديث
        </button>
      </div>

      {/* إحصائيات */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {(stats.byAction || []).map((s) => (
          <div
            key={s._id}
            className={`rounded-xl border p-4 ${
              ACTION_LABELS[s._id]?.color || "bg-white"
            }`}
          >
            <p className="text-xs opacity-70">
              {ACTION_LABELS[s._id]?.icon}{" "}
              {ACTION_LABELS[s._id]?.label || s._id}
            </p>
            <p className="mt-1 text-lg font-extrabold">{s.count}</p>
          </div>
        ))}
      </div>

      {/* فلاتر */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              من تاريخ
            </label>
            <input
              type="date"
              value={filters.from}
              onChange={(e) =>
                setFilters({ ...filters, from: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={filters.to}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              نوع الحركة
            </label>
            <select
              value={filters.action}
              onChange={(e) =>
                setFilters({ ...filters, action: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">الكل</option>
              <option value="create">إضافة</option>
              <option value="update">تعديل</option>
              <option value="delete">حذف</option>
              <option value="login">دخول</option>
              <option value="logout">خروج</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              الجزء
            </label>
            <select
              value={filters.entity}
              onChange={(e) =>
                setFilters({ ...filters, entity: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">الكل</option>
              {Object.entries(ENTITY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              المصدر
            </label>
            <select
              value={filters.source}
              onChange={(e) =>
                setFilters({ ...filters, source: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">الكل</option>
              <option value="employee">موظف</option>
              <option value="external">خارجي</option>
              <option value="system">تلقائي</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              بحث
            </label>
            <input
              type="text"
              placeholder="اسم المستخدم أو التفاصيل"
              value={filters.search}
              onChange={(e) =>
                setFilters({ ...filters, search: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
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
            onClick={resetFilters}
            className="px-4 py-2 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            مسح
          </button>
        </div>
      </div>

      {/* الجدول */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : logs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد حركات في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="text-right font-bold px-4 py-3">الوقت</th>
                  <th className="text-right font-bold px-4 py-3">المستخدم</th>
                  <th className="text-right font-bold px-4 py-3">الحركة</th>
                  <th className="text-right font-bold px-4 py-3">الجزء</th>
                  <th className="text-right font-bold px-4 py-3">التفاصيل</th>
                  <th className="text-right font-bold px-4 py-3">المصدر</th>
                  <th className="text-right font-bold px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const a = ACTION_LABELS[log.action] || {};
                  const e = ENTITY_LABELS[log.entity] || log.entity;
                  const s = SOURCE_LABELS[log.source] || {};
                  const isOpen = expanded === log._id;

                  return (
                    <tr
                      key={log._id}
                      className="border-t hover:bg-gray-50 align-top"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-600">
                        {new Date(log.timestamp).toLocaleString("ar-EG", {
                          timeZone: "Africa/Cairo",
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-brand-green-900">
                          {log.username}
                        </p>
                        {log.userRole && (
                          <p className="text-xs text-gray-500">
                            {log.userRole === "admin" ? "أدمن" : "موظف"}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded text-xs font-bold ${
                            a.color || ""
                          }`}
                        >
                          {a.icon} {a.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {e}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 max-w-xs">
                        <div className="truncate">
                          {log.entityName || "—"}
                        </div>
                        {isOpen && (
                          <DiffPreview
                            before={log.before}
                            after={log.after}
                          />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded text-xs font-bold ${
                            s.color || ""
                          }`}
                        >
                          {s.label || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {(log.before || log.after) && (
                          <button
                            onClick={() =>
                              setExpanded(isOpen ? null : log._id)
                            }
                            className="text-xs font-bold text-brand-green-700 hover:underline whitespace-nowrap"
                          >
                            {isOpen ? "▲ إخفاء" : "▼ التفاصيل"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}