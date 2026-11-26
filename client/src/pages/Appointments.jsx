import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

export default function Appointments() {
  const [data, setData] = useState({ appointments: [], totals: {} });
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.get("/appointments?status=pending")
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const approve = async (id) => {
    if (!window.confirm("تأكيد الموافقة على الحجز؟")) return;
    try {
      await api.patch(`/appointments/${id}/approve`);
      load();
    } catch (e) {
      alert("خطأ: " + (e.response?.data?.message || e.message));
    }
  };

  const cancel = async (id) => {
    if (!window.confirm("إلغاء الحجز؟")) return;
    try {
      await api.patch(`/appointments/${id}/cancel`);
      load();
    } catch (e) {
      alert("خطأ: " + (e.response?.data?.message || e.message));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link to="/" className="text-sm text-brand-green-700 hover:underline">
          ← رجوع للداش بورد
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">الحجوزات</h1>
        <p className="text-sm text-gray-500 mt-1">حجوزات الكشوف من صفحة اللوجين</p>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : data.appointments?.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد حجوزات معلقة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm min-w-[700px]">
            <thead className="bg-brand-green-50 text-brand-green-900">
              <tr>
                <th className="text-right font-bold px-4 py-3">رقم الحجز</th>
                <th className="text-right font-bold px-4 py-3">المريض</th>
                <th className="text-right font-bold px-4 py-3">التليفون</th>
                <th className="text-right font-bold px-4 py-3">الدكتور</th>
                <th className="text-right font-bold px-4 py-3">التاريخ</th>
                <th className="text-right font-bold px-4 py-3">الحالة</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {data.appointments.map((a) => (
                <tr key={a._id} className="border-t hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono font-bold text-brand-green-900">
                    {a.bookingNumber}
                  </td>
                  <td className="px-4 py-3">{a.patientName}</td>
                  <td className="px-4 py-3">{a.phone}</td>
                  <td className="px-4 py-3">{a.doctor?.name || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {new Date(a.requestedAt).toLocaleDateString("ar-EG")}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${
                      a.status === "scheduled" ? "bg-blue-100 text-blue-700"
                      : a.status === "completed" ? "bg-brand-green-100 text-brand-green-800"
                      : "bg-gray-100 text-gray-600"
                    }`}>
                      {a.status === "scheduled" ? "📅 محجوز" :
                       a.status === "completed" ? "✅ مكتمل" :
                       "❌ ملغي"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-left">
                    {a.status === "pending" && (
                      <div className="flex gap-2">
                        <button onClick={() => approve(a._id)} className="text-xs font-bold text-green-700 hover:underline">
                          ✅ موافقة
                        </button>
                        <button onClick={() => cancel(a._id)} className="text-xs font-bold text-red-600 hover:underline">
                          ❌ إلغاء
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}