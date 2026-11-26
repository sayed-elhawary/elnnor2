import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

export default function Batches() {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.get("/batches")
      .then((r) => setBatches(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link to="/" className="text-sm text-brand-green-700 hover:underline">← رجوع للداش بورد</Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">إذون الصرف الجماعي</h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            🔄 تحديث
          </button>
          <Link to="/batches/statement" className="px-4 py-2.5 rounded-lg font-bold text-brand-green-900 bg-white border border-brand-green-200 hover:bg-brand-green-50">كشف جماعي</Link>
          <Link to="/batches/new" className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300">+ إذن جديد</Link>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : batches.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد إذون
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.map((b) => {
            /* ← جديد: حساب نسبة الاستلام */
            const receivedCount = b.receivedCount || 0;
            const total = b.targetCount || b.recipientCount || 0;
            const progress = total > 0 ? Math.round((receivedCount / total) * 100) : 0;

            return (
              <Link
                key={b._id}
                to={`/batches/${b._id}`}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition overflow-hidden"
              >
                <div className="h-1 bg-brand-yellow-400" />
                <div className="p-5 space-y-2">
                  <div className="flex justify-between items-start gap-2">
                    <h3 className="font-extrabold text-brand-green-900">{b.box?.name || "—"}</h3>
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-md ${
                        b.status === "completed"
                          ? "bg-brand-green-100 text-brand-green-800"
                          : "bg-brand-yellow-100 text-brand-green-900"
                      }`}
                    >
                      {b.status === "completed" ? "✅ مكتمل" : "⏳ جاري"}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600">{new Date(b.date).toLocaleDateString("ar-EG")}</p>
                  <p className="text-sm text-gray-600">{b.items?.length || 0} صنف</p>
                  <p className="text-xl font-extrabold text-brand-green-900">{Number(b.totalValue).toLocaleString()} ج</p>
                  <p className="text-xs text-gray-500">{b.targetCount} مستفيد</p>

                  {/* ← جديد: شريط تقدم */}
                  <div className="mt-2">
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>الاستلام</span>
                      <span>{receivedCount} / {total} ({progress}%)</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          progress === 100 ? "bg-brand-green-500" : "bg-brand-yellow-500"
                        }`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}