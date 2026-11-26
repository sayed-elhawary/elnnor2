import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

const today = () => new Date().toISOString().split("T")[0];

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().split("T")[0];
}

export default function VisitReports() {
  const { isAdmin } = useAuth();
  const canSeeMoney = isAdmin();

  const [doctors, setDoctors] = useState([]);
  const [data, setData] = useState({ rows: [], totals: {} });
  const [loading, setLoading] = useState(true);

  /* الفلاتر */
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today());
  const [doctor, setDoctor] = useState("");
  const [q, setQ] = useState("");
  const [activeSearch, setActiveSearch] = useState("");

  /* تحميل الدكاترة */
  useEffect(() => {
    api.get("/doctors").then((r) => setDoctors(r.data || []));
  }, []);

  /* تحميل التقرير */
  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.append("from", from);
    if (to) p.append("to", to);
    if (doctor) p.append("doctor", doctor);
    if (activeSearch) p.append("q", activeSearch);

    api
      .get(`/visits/reports?${p}`)
      .then((r) => setData(r.data))
      .catch(() => setData({ rows: [], totals: {} }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    /* eslint-disable-next-line */
  }, [from, to, doctor, activeSearch]);

  const applySearch = () => setActiveSearch(q.trim());
  const clearSearch = () => {
    setQ("");
    setActiveSearch("");
  };

  const resetFilters = () => {
    setFrom(daysAgo(30));
    setTo(today());
    setDoctor("");
    setQ("");
    setActiveSearch("");
  };

  const rows = data.rows || [];
  const totals = data.totals || {};

  /* تصدير CSV */
  const exportCSV = () => {
    const header = [
      "اسم المريض",
      "التليفون",
      "رقم البطاقة",
      "عدد الكشوف",
      "كشف جديد",
      "إعادة",
      "مصروفة",
      "معلقة",
      canSeeMoney ? "إجمالي الرسوم" : "",
      "آخر كشف",
    ].filter(Boolean);

    const body = rows.map((r) => [
      r.patient.name || "",
      r.patient.phone || "",
      r.patient.nationalId || "",
      r.visitsCount,
      r.newCount,
      r.followupCount,
      r.dispensedCount,
      r.pendingCount,
      ...(canSeeMoney ? [r.totalFees] : []),
      r.lastVisit ? new Date(r.lastVisit).toLocaleDateString("ar-EG") : "",
    ]);

    const csv = [header, ...body]
      .map((row) => row.map((c) => `"${c}"`).join(","))
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `تقرير-الكشوف-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            to="/visits"
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← رجوع للكشوف
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            تقرير الكشوف الطبية
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            إحصائيات تجميعية: عدد الكشوف والإعادات لكل مريض
          </p>
        </div>
        <button
          onClick={exportCSV}
          disabled={rows.length === 0}
          className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-50"
        >
          📥 تصدير Excel/CSV
        </button>
      </div>

      {/* فلاتر */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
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
              الدكتور
            </label>
            <select
              value={doctor}
              onChange={(e) => setDoctor(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">كل الدكاترة</option>
              {doctors.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              اسم المريض / التليفون / البطاقة
            </label>
            <div className="flex gap-1">
              <input
                type="text"
                placeholder="ابحث..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applySearch();
                  }
                }}
                className="flex-1 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 min-w-0"
              />
              <button
                onClick={applySearch}
                className="px-3 py-2 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 text-sm shrink-0"
              >
                بحث
              </button>
            </div>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap items-center">
          <QuickRange
            label="اليوم"
            from={today()}
            to={today()}
            setFrom={setFrom}
            setTo={setTo}
          />
          <QuickRange
            label="آخر 7 أيام"
            from={daysAgo(7)}
            to={today()}
            setFrom={setFrom}
            setTo={setTo}
          />
          <QuickRange
            label="آخر 30 يوم"
            from={daysAgo(30)}
            to={today()}
            setFrom={setFrom}
            setTo={setTo}
          />
          <QuickRange
            label="هذا الشهر"
            from={`${new Date().getFullYear()}-${String(
              new Date().getMonth() + 1
            ).padStart(2, "0")}-01`}
            to={today()}
            setFrom={setFrom}
            setTo={setTo}
          />
          {activeSearch && (
            <button
              onClick={clearSearch}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100"
            >
              ✕ مسح البحث: "{activeSearch}"
            </button>
          )}
          <button
            onClick={resetFilters}
            className="px-4 py-2 rounded-lg text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            مسح الفلاتر
          </button>
        </div>
      </div>

      {/* إحصائيات إجمالية */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="عدد المرضى" value={totals.patientsCount || 0} />
        <Stat
          label="إجمالي الكشوف"
          value={totals.visitsCount || 0}
          accent="green"
        />
        <Stat
          label="كشوف جديدة"
          value={totals.newCount || 0}
          accent="blue"
        />
        <Stat
          label="إعادات"
          value={totals.followupCount || 0}
          accent="yellow"
        />
      </div>

      {canSeeMoney && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Stat
            label="إجمالي الرسوم"
            value={`${(totals.totalFees || 0).toLocaleString()} ج`}
          />
          <Stat
            label="روشتات مصروفة"
            value={totals.dispensedCount || 0}
            accent="green"
          />
          <Stat
            label="روشتات معلقة"
            value={totals.pendingCount || 0}
            accent="yellow"
          />
        </div>
      )}

      {/* الجدول */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد كشوف مطابقة للفلاتر
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[800px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="text-right font-bold px-4 py-3">#</th>
                  <th className="text-right font-bold px-4 py-3">المريض</th>
                  <th className="text-right font-bold px-4 py-3">التليفون</th>
                  <th className="text-right font-bold px-4 py-3">الكشوف</th>
                  <th className="text-right font-bold px-4 py-3">جديد</th>
                  <th className="text-right font-bold px-4 py-3">إعادة</th>
                  {canSeeMoney && (
                    <th className="text-right font-bold px-4 py-3">
                      الرسوم
                    </th>
                  )}
                  <th className="text-right font-bold px-4 py-3">مصروفة</th>
                  <th className="text-right font-bold px-4 py-3">معلقة</th>
                  <th className="text-right font-bold px-4 py-3">
                    آخر كشف
                  </th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={r.patient._id} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/cases/${r.patient._id}`}
                        className="font-bold text-brand-green-900 hover:underline"
                      >
                        {r.patient.name}
                      </Link>
                      {r.patient.nationalId && (
                        <div className="text-xs text-gray-500">
                          {r.patient.nationalId}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">
                      {r.patient.phone || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 rounded bg-brand-green-100 text-brand-green-900 text-xs font-extrabold">
                        {r.visitsCount}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 rounded bg-blue-100 text-blue-800 text-xs font-bold">
                        {r.newCount}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 rounded bg-brand-yellow-100 text-brand-green-900 text-xs font-bold">
                        {r.followupCount}
                      </span>
                    </td>
                    {canSeeMoney && (
                      <td className="px-4 py-3 font-bold text-red-600 whitespace-nowrap">
                        {Number(r.totalFees).toLocaleString()} ج
                      </td>
                    )}
                    <td className="px-4 py-3 text-xs">
                      <span className="text-brand-green-700 font-bold">
                        {r.dispensedCount}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="text-brand-yellow-700 font-bold">
                        {r.pendingCount}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">
                      {r.lastVisit
                        ? new Date(r.lastVisit).toLocaleDateString("ar-EG")
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-left">
                      <Link
                        to={`/visits?patient=${r.patient._id}`}
                        className="text-xs font-bold text-brand-green-700 hover:underline whitespace-nowrap"
                      >
                        عرض الكشوف →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-brand-green-100 bg-gray-50">
                  <td
                    colSpan={3}
                    className="px-4 py-3 font-extrabold text-brand-green-900"
                  >
                    الإجمالي
                  </td>
                  <td className="px-4 py-3 font-extrabold text-brand-green-900">
                    {totals.visitsCount}
                  </td>
                  <td className="px-4 py-3 font-extrabold text-blue-800">
                    {totals.newCount}
                  </td>
                  <td className="px-4 py-3 font-extrabold text-brand-yellow-700">
                    {totals.followupCount}
                  </td>
                  {canSeeMoney && (
                    <td className="px-4 py-3 font-extrabold text-red-600 whitespace-nowrap">
                      {Number(totals.totalFees || 0).toLocaleString()} ج
                    </td>
                  )}
                  <td className="px-4 py-3 font-extrabold text-brand-green-700">
                    {totals.dispensedCount}
                  </td>
                  <td className="px-4 py-3 font-extrabold text-brand-yellow-700">
                    {totals.pendingCount}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Helpers ---------- */
function QuickRange({ label, from, to, setFrom, setTo }) {
  return (
    <button
      onClick={() => {
        setFrom(from);
        setTo(to);
      }}
      className="px-3 py-1.5 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
    >
      {label}
    </button>
  );
}

function Stat({ label, value, accent = "gray" }) {
  const styles = {
    gray: "bg-white border-gray-100",
    green: "bg-brand-green-50 border-brand-green-200 text-brand-green-900",
    yellow: "bg-brand-yellow-100 border-brand-yellow-300 text-brand-green-900",
    blue: "bg-blue-50 border-blue-200 text-blue-900",
  };
  return (
    <div className={`rounded-xl border p-4 ${styles[accent]}`}>
      <p className="text-xs opacity-70">{label}</p>
      <p className="mt-1 text-lg font-extrabold">{value}</p>
    </div>
  );
}