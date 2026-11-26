import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../api";

export default function DonorStatement() {
  const { id } = useParams();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.append("from", from);
    if (to) p.append("to", to);
    api.get(`/donors/${id}/statement?${p}`)
      .then(r => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);

  if (loading && !data) {
    return <div className="text-center py-16 text-gray-400">جاري التحميل...</div>;
  }
  if (!data) {
    return <div className="text-center py-16 text-red-500">تعذّر تحميل البيانات</div>;
  }

  const { donor, donations, total, count } = data;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link to="/" className="text-sm text-brand-green-700 hover:underline">
            ← رجوع للداش بورد
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            كشف حساب: {donor.name}
          </h1>
        </div>
        <Link
          to="/donations/new"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm"
        >
          + تبرع جديد
        </Link>
      </div>

      {/* بطاقة بيانات المتبرع */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-1 bg-brand-yellow-400" />
        <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <InfoItem label="الاسم" value={donor.name} />
          <InfoItem label="التليفون" value={donor.phone || "-"} />
          <InfoItem label="العنوان" value={donor.address || "-"} />
        </div>
      </div>

      {/* إحصائيات */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat label="عدد التبرعات" value={count} accent="green" />
        <Stat label="إجمالي التبرعات" value={`${Number(total).toLocaleString()} ج`} accent="yellow" />
        <Stat
          label="متوسط التبرع"
          value={`${count ? Math.round(total / count).toLocaleString() : 0} ج`}
          accent="green"
        />
      </div>

      {/* فلتر التاريخ */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">من تاريخ</label>
            <input
              type="date"
              value={from}
              onChange={e => setFrom(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">إلى تاريخ</label>
            <input
              type="date"
              value={to}
              onChange={e => setTo(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
          </div>
          <button
            onClick={load}
            className="px-6 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 transition shadow-sm"
          >
            تطبيق
          </button>
        </div>
      </div>

      {/* جدول التبرعات */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-brand-green-900">التبرعات</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              التحويلات بين الخزائن لا تظهر هنا — تظهر في كشف الخزنة
            </p>
          </div>
          <span className="text-xs text-gray-500 shrink-0">{donations.length} سجل</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead className="bg-brand-green-50 text-brand-green-900">
              <tr>
                <th className="text-right font-bold px-5 py-3">التاريخ</th>
                <th className="text-right font-bold px-5 py-3">الخزنة</th>
                <th className="text-right font-bold px-5 py-3">المبلغ</th>
                <th className="text-right font-bold px-5 py-3">ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              {donations.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center text-gray-500 py-12">
                    لا توجد تبرعات في هذه الفترة
                  </td>
                </tr>
              ) : (
                donations.map(d => (
                  <tr key={d._id} className="border-t border-gray-100 hover:bg-gray-50 transition">
                    <td className="px-5 py-3 text-gray-700 whitespace-nowrap">
                      {new Date(d.date).toLocaleDateString("ar-EG")}
                    </td>
                    <td className="px-5 py-3">
                      {d.box ? (
                        <Link
                          to={`/boxes/${d.box._id}/statement`}
                          className="inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-brand-green-100 text-brand-green-800 hover:bg-brand-green-200 transition"
                        >
                          {d.box.name}
                        </Link>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-bold text-brand-green-700 whitespace-nowrap">
                      {Number(d.amount).toLocaleString()} ج
                    </td>
                    <td className="px-5 py-3 text-gray-600">{d.note || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
            {donations.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-brand-green-100 bg-gray-50">
                  <td colSpan={2} className="px-5 py-3 font-bold text-brand-green-900">
                    الإجمالي
                  </td>
                  <td className="px-5 py-3 font-extrabold text-brand-green-900 whitespace-nowrap">
                    {Number(total).toLocaleString()} ج
                  </td>
                  <td className="px-5 py-3" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

/* ===== مكونات مساعدة ===== */
function InfoItem({ label, value }) {
  return (
    <div>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="font-bold text-brand-green-900 truncate">{value}</p>
    </div>
  );
}

function Stat({ label, value, accent = "green" }) {
  const accents = {
    green: "from-brand-green-700 to-brand-green-900 text-white",
    yellow: "from-brand-yellow-400 to-brand-yellow-500 text-brand-green-900",
  };
  return (
    <div className={`rounded-2xl p-5 shadow-sm bg-gradient-to-br ${accents[accent]}`}>
      <p className="text-xs opacity-80 font-medium">{label}</p>
      <p className="mt-2 text-2xl font-extrabold">{value}</p>
    </div>
  );
}