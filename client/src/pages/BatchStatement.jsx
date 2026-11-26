import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import api from "../api";

export default function BatchStatement() {
  const location = useLocation();

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.append("from", from);
    if (to) p.append("to", to);
    api
      .get(`/batches/statement/summary?${p}`, {
        headers: { "Cache-Control": "no-cache" },
      })
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    /* eslint-disable-next-line */
  }, []);

  /* 🆕 إعادة التحميل عند الرجوع للتاب أو للنافذة */
  useEffect(() => {
    const refresh = () => load();

    window.addEventListener("focus", refresh);

    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    /* eslint-disable-next-line */
  }, [from, to]);

  /* 🆕 إعادة التحميل عند تغيير الـ route */
  useEffect(() => {
    if (location.pathname === "/batches/statement") load();
    /* eslint-disable-next-line */
  }, [location.pathname]);

  /* 🆕 إعادة التحميل التلقائي لما الفلاتر تتغير */
  useEffect(() => {
    const timer = setTimeout(load, 400);
    return () => clearTimeout(timer);
    /* eslint-disable-next-line */
  }, [from, to]);

  const filtered = (data?.batches || []).filter(
    (b) =>
      !search ||
      b.box?.includes(search) ||
      b.items?.some((i) => i.name?.includes(search))
  );

  const clearFilters = () => {
    setFrom("");
    setTo("");
    setSearch("");
    setTimeout(load, 0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link to="/batches" className="text-sm text-brand-green-700 hover:underline">
            ← رجوع للإذون
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            كشف حساب جماعي
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 transition shadow-sm"
          >
            🔄 تحديث
          </button>
          <Link
            to="/batches/new"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm"
          >
            + إذن صرف جديد
          </Link>
        </div>
      </div>

      {/* فلتر */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              من تاريخ
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <button
            onClick={load}
            className="px-6 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 transition shadow-sm"
          >
            تطبيق
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 items-end">
          <div className="flex-1">
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              بحث بالخزنة أو الصنف
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="مثال: إطعام / فرخة"
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <button
            onClick={clearFilters}
            className="px-4 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
          >
            مسح الفلاتر
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : (
        <>
          {/* إحصائيات */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat
              label="عدد الإذون"
              value={data.totals.batchCount}
              accent="green"
            />
            <Stat
              label="إجمالي القيمة"
              value={`${Number(data.totals.totalValue).toLocaleString()} ج`}
              accent="yellow"
            />
            <Stat
              label="إجمالي المستفيدين"
              value={data.totals.totalRecipients}
              accent="green"
            />
            <Stat
              label="نسبة الاستلام"
              value={
                data.totals.totalRecipients > 0
                  ? `${Math.round(
                      (data.totals.totalReceived / data.totals.totalRecipients) * 100
                    )}%`
                  : "—"
              }
              accent="green"
              subtitle={`${data.totals.totalReceived} / ${data.totals.totalRecipients}`}
            />
          </div>

          {/* الجدول */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="font-bold text-brand-green-900">الإذون</h2>
              <span className="text-xs text-gray-500">
                {filtered.length} / {data.batches.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[850px]">
                <thead className="bg-brand-green-50 text-brand-green-900">
                  <tr>
                    <th className="text-right font-bold px-4 py-3">التاريخ</th>
                    <th className="text-right font-bold px-4 py-3">الخزنة</th>
                    <th className="text-right font-bold px-4 py-3">الأصناف</th>
                    <th className="text-right font-bold px-4 py-3">القيمة</th>
                    <th className="text-right font-bold px-4 py-3">المستفيدين</th>
                    <th className="text-right font-bold px-4 py-3">استلموا</th>
                    <th className="text-right font-bold px-4 py-3">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-gray-500">
                        {data.batches.length === 0
                          ? "لا توجد إذون في الفترة"
                          : "لا توجد نتائج مطابقة للبحث"}
                      </td>
                    </tr>
                  ) : (
                    filtered.map((b) => {
                      const percent =
                        b.recipientCount > 0
                          ? Math.round((b.receivedCount / b.recipientCount) * 100)
                          : 0;
                      return (
                        <tr key={b._id} className="border-t hover:bg-gray-50">
                          <td className="px-4 py-3 whitespace-nowrap">
                            {new Date(b.date).toLocaleDateString("ar-EG")}
                          </td>
                          <td className="px-4 py-3 font-bold text-brand-green-900">
                            {b.box || "—"}
                          </td>
                          <td className="px-4 py-3 text-gray-600 max-w-xs truncate">
                            {b.items?.length > 0
                              ? b.items
                                  .map((i) => `${i.name} ×${i.qty}`)
                                  .join("، ")
                              : "—"}
                          </td>
                          <td className="px-4 py-3 font-bold text-brand-green-700 whitespace-nowrap">
                            {Number(b.totalValue).toLocaleString()} ج
                          </td>
                          <td className="px-4 py-3">{b.recipientCount}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-brand-green-500"
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                              <span className="text-xs text-gray-600">
                                {b.receivedCount} / {b.recipientCount}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <StatusBadge status={b.status} />
                              <Link
                                to={`/batches/${b._id}`}
                                className="text-xs font-bold text-brand-green-700 hover:underline"
                              >
                                تفاصيل
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filtered.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-brand-green-100 bg-gray-50">
                      <td
                        colSpan={3}
                        className="px-4 py-3 font-bold text-brand-green-900"
                      >
                        الإجمالي (المعروض)
                      </td>
                      <td className="px-4 py-3 font-extrabold text-brand-green-900 whitespace-nowrap">
                        {filtered
                          .reduce((s, b) => s + (b.totalValue || 0), 0)
                          .toLocaleString()}{" "}
                        ج
                      </td>
                      <td className="px-4 py-3 font-extrabold text-brand-green-900">
                        {filtered.reduce((s, b) => s + (b.recipientCount || 0), 0)}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-brand-green-900 whitespace-nowrap">
                        {filtered.reduce((s, b) => s + (b.receivedCount || 0), 0)}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, accent = "green", subtitle }) {
  const styles =
    accent === "yellow"
      ? "bg-gradient-to-br from-brand-yellow-400 to-brand-yellow-500 text-brand-green-900"
      : "bg-gradient-to-br from-brand-green-700 to-brand-green-900 text-white";

  return (
    <div className={`rounded-2xl p-4 shadow-sm ${styles}`}>
      <p className="text-xs opacity-80 font-medium">{label}</p>
      <p className="mt-1 text-xl font-extrabold">{value}</p>
      {subtitle && <p className="text-xs opacity-70 mt-0.5">{subtitle}</p>}
    </div>
  );
}

function StatusBadge({ status }) {
  return status === "completed" ? (
    <span className="px-2 py-1 rounded text-xs font-bold bg-brand-green-100 text-brand-green-800 whitespace-nowrap">
      ✅ مكتمل
    </span>
  ) : (
    <span className="px-2 py-1 rounded text-xs font-bold bg-brand-yellow-100 text-brand-green-900 whitespace-nowrap">
      ⏳ جاري
    </span>
  );
}