import logo from "../../logo.png";

export default function PrescriptionPrint({ visit, onClose }) {
  const handlePrint = () => window.print();

  /* توقيت مصر */
  const today = new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const time = new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date());

  return (
    <div className="fixed inset-0 z-50 bg-black/60 overflow-y-auto p-4 print:p-0 print:bg-white">
      {/* ═══ أزرار التحكم (تختفي في الطباعة) ═══ */}
      <div className="max-w-3xl mx-auto mb-3 flex justify-between items-center gap-2 print:hidden">
        <div className="text-white text-sm">
          <p className="font-bold">معاينة الروشتة</p>
          <p className="text-xs text-white/70">اضغط طباعة لفتح نافذة الطباعة</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handlePrint}
            className="px-5 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 shadow"
          >
            🖨️ طباعة
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-white hover:bg-gray-100 shadow"
          >
            ✕ إغلاق
          </button>
        </div>
      </div>

      {/* ═══ صفحة A4 ═══ */}
      <div
        className="prescription-page mx-auto bg-white shadow-2xl relative overflow-hidden print:shadow-none"
        style={{
          width: "100%",
          maxWidth: "210mm",
          minHeight: "297mm",
          padding: "12mm 15mm",
          direction: "rtl",
          fontFamily: "Tahoma, Arial, sans-serif",
        }}
      >
        {/* ═══ العلامة المائية (اللوجو شفاف) ═══ */}
        <div
          className="absolute inset-0 pointer-events-none flex items-center justify-center"
          style={{ opacity: 0.06, zIndex: 0 }}
        >
          <img
            src={logo}
            alt=""
            style={{
              width: "65%",
              maxWidth: "380px",
              transform: "rotate(-25deg)",
              filter: "grayscale(100%)",
            }}
          />
        </div>

        {/* ═══ المحتوى (فوق العلامة المائية) ═══ */}
        <div style={{ position: "relative", zIndex: 1 }}>

          {/* ──── ترويسة ──── */}
          <div className="flex items-start justify-between pb-4 border-b-2 border-brand-green-700">
            <div className="flex items-center gap-3">
              <div className="w-16 h-16 rounded-full overflow-hidden ring-2 ring-brand-yellow-400 bg-white shadow">
                <img
                  src={logo}
                  alt="شعار"
                  className="w-full h-full object-contain p-1"
                />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-brand-green-900 leading-tight">
                  مؤسسة النور الخيرية
                </h1>
                <p className="text-xs text-brand-green-700 font-bold">بجصفا</p>
                <p className="text-[10px] text-gray-500 mt-0.5">
                  نظام إدارة العيادات والروشتات
                </p>
              </div>
            </div>

            <div className="text-left">
              <div className="bg-brand-green-900 text-white px-3 py-1.5 rounded-lg text-center">
                <p className="text-[10px] leading-tight">رقم الكشف</p>
                <p className="text-lg font-mono font-extrabold leading-tight">
                  #{visit.visitNumber}
                </p>
              </div>
              <p className="text-[10px] text-gray-500 mt-1 text-center">
                {visit.type === "followup" ? "إعادة" : "كشف جديد"}
              </p>
            </div>
          </div>

          {/* ──── بيانات المريض ──── */}
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm bg-brand-green-50 border border-brand-green-200 rounded-lg p-3">
            <div>
              <span className="text-[10px] text-gray-500">اسم المريض:</span>
              <p className="font-bold text-brand-green-900 text-sm">
                {visit.patient?.name || "—"}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-gray-500">التليفون:</span>
              <p className="font-bold text-brand-green-900 text-sm">
                {visit.patient?.phone || "—"}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-gray-500">الرقم القومي:</span>
              <p className="font-mono font-bold text-brand-green-900 text-sm">
                {visit.patient?.nationalId || "—"}
              </p>
            </div>
            <div>
              <span className="text-[10px] text-gray-500">التاريخ:</span>
              <p className="font-bold text-brand-green-900 text-sm">
                {today} — {time}
              </p>
            </div>
          </div>

          {/* ──── بيانات الطبيب ──── */}
          <div className="mt-3 bg-white border border-gray-200 rounded-lg p-3 flex justify-between items-center">
            <div>
              <span className="text-[10px] text-gray-500">الطبيب المعالج:</span>
              <p className="font-bold text-brand-green-900 text-sm">
                {visit.doctor?.name || "—"}
              </p>
              {visit.doctor?.specialty && (
                <p className="text-[10px] text-gray-500">{visit.doctor.specialty}</p>
              )}
            </div>
            {visit.doctor?.phone && (
              <div className="text-left">
                <span className="text-[10px] text-gray-500">تليفون الطبيب:</span>
                <p className="text-xs text-gray-700">{visit.doctor.phone}</p>
              </div>
            )}
          </div>

          {/* ──── الشكوى ──── */}
          {visit.complaint && (
            <div className="mt-4">
              <h3 className="flex items-center gap-2 font-bold text-brand-green-900 mb-1.5 text-sm">
                <span className="w-1 h-4 bg-brand-green-700 rounded"></span>
                شكوى المريض
              </h3>
              <p className="text-xs bg-gray-50 border border-gray-200 rounded p-2">
                {visit.complaint}
              </p>
            </div>
          )}

          {/* ──── التشخيص ──── */}
          {visit.diagnosis && (
            <div className="mt-4">
              <h3 className="flex items-center gap-2 font-bold text-brand-green-900 mb-1.5 text-sm">
                <span className="w-1 h-4 bg-brand-green-700 rounded"></span>
                التشخيص
              </h3>
              <div className="bg-gray-50 border border-gray-200 rounded p-2 min-h-[45px] text-xs">
                {visit.diagnosis}
              </div>
            </div>
          )}

          {/* ──── الروشتة (Rx) ──── */}
          {visit.prescription?.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between mb-1.5">
                <h3 className="flex items-center gap-2 font-bold text-brand-green-900 text-sm">
                  <span className="w-1 h-4 bg-brand-green-700 rounded"></span>
                  الروشتة
                </h3>
                <span className="text-2xl font-serif text-brand-green-700 leading-none">
                  ℞
                </span>
              </div>
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-brand-green-900 text-white">
                    <tr>
                      <th className="px-2 py-1.5 text-right w-8">#</th>
                      <th className="px-2 py-1.5 text-right">اسم الدواء</th>
                      <th className="px-2 py-1.5 text-right">الجرعة</th>
                      <th className="px-2 py-1.5 text-right">المدة</th>
                      <th className="px-2 py-1.5 text-right">ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visit.prescription.map((p, i) => (
                      <tr
                        key={i}
                        className={i % 2 === 0 ? "bg-white" : "bg-gray-50"}
                      >
                        <td className="px-2 py-1.5 text-center font-mono">
                          {i + 1}
                        </td>
                        <td className="px-2 py-1.5 font-bold text-brand-green-900">
                          {p.drugName}
                        </td>
                        <td className="px-2 py-1.5">{p.dose || "—"}</td>
                        <td className="px-2 py-1.5">{p.duration || "—"}</td>
                        <td className="px-2 py-1.5 text-gray-600">
                          {p.notes || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ──── التوقيع والختم ──── */}
          <div className="mt-10 flex justify-between items-end">
            <div className="text-center">
              <div className="w-28 border-t-2 border-gray-400 pt-1 mt-12">
                <p className="text-[10px] text-gray-500">توقيع الطبيب</p>
              </div>
            </div>
            <div className="text-center">
              <div className="w-28 border-t-2 border-gray-400 pt-1 mt-12">
                <p className="text-[10px] text-gray-500">ختم المؤسسة</p>
              </div>
            </div>
          </div>

          {/* ──── فوتر ──── */}
          <div className="mt-6 pt-2 border-t border-gray-300 text-center">
            <p className="text-[10px] text-gray-500">
              مؤسسة النور الخيرية بجصفا — جميع الحقوق محفوظة
            </p>
            <p className="text-[9px] text-gray-400 mt-0.5">
              طُبعت في {today} — {time}
            </p>
          </div>
        </div>
      </div>

      {/* ═══ CSS للطباعة ═══ */}
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 0;
          }

          body * {
            visibility: hidden;
          }

          .prescription-page,
          .prescription-page * {
            visibility: visible;
          }

          .prescription-page {
            position: absolute;
            left: 0;
            top: 0;
            width: 210mm;
            min-height: 297mm;
            box-shadow: none !important;
            margin: 0 !important;
          }

          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}