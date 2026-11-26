import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "../api";

export default function Booking() {
  const [step, setStep] = useState("check");
  const [nationalId, setNationalId] = useState("");
  const [type, setType] = useState("new");
  const [notes, setNotes] = useState("");
  const [doctor, setDoctor] = useState("");
  const [patient, setPatient] = useState(null);
  const [booking, setBooking] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [doctors, setDoctors] = useState([]);

  /* جلب الدكاترة */
  useEffect(() => {
    api.get("/public/doctors").then((r) => setDoctors(r.data));
  }, []);

  const check = async (e) => {
    e.preventDefault();
    setErr("");
    if (!nationalId.trim()) return setErr("أدخل الرقم القومي");

    setLoading(true);
    try {
      const { data } = await api.get(`/public/check-national-id/${nationalId.trim()}`);
      if (data.exists) {
        setPatient(data.case);
        setStep("found");
      } else {
        setErr("الرقم القومي غير مسجل في النظام. سجل حالتك أولاً من الإدارة.");
      }
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في التحقق");
    } finally {
      setLoading(false);
    }
  };

  const book = async () => {
    setErr("");
    if (!doctor) return setErr("اختر الدكتور");
    setLoading(true);
    try {
      const { data } = await api.post("/public/appointments", {
        nationalId: nationalId.trim(),
        type,
        notes,
        doctor,
      });
      setBooking(data);
      setStep("success");
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحجز");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-brand-green-900 bg-[radial-gradient(ellipse_at_top_right,_var(--color-brand-green-700),_var(--color-brand-green-900)_60%)]">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
        <div className="h-1.5 bg-brand-yellow-400" />

        <div className="p-8 space-y-4">
          <div className="text-center">
            <h1 className="text-2xl font-extrabold text-brand-green-900">
              حجز كشف / إعادة
            </h1>
            <p className="text-sm text-gray-500 mt-1">بدون تسجيل دخول</p>
          </div>

          {err && (
            <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
              {err}
            </div>
          )}

          {/* الخطوة 1: إدخال الرقم القومي */}
          {step === "check" && (
            <form onSubmit={check} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  الرقم القومي
                </label>
                <input
                  type="text"
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  required
                  placeholder="14 رقم"
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
              >
                {loading ? "جاري التحقق..." : "تحقق"}
              </button>
              <Link
                to="/login"
                className="block text-center text-sm text-brand-green-700 hover:underline"
              >
                ← رجوع لتسجيل الدخول
              </Link>
            </form>
          )}

          {/* الخطوة 2: تأكيد الحجز */}
          {step === "found" && (
            <div className="space-y-4">
              <div className="bg-brand-green-50 border border-brand-green-200 rounded-lg p-4">
                <p className="text-xs text-gray-600 mb-1">المريض</p>
                <p className="font-bold text-brand-green-900 text-lg">{patient.name}</p>
                <p className="text-sm text-gray-600">{patient.phone}</p>
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  نوع الحجز
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setType("new")}
                    className={`py-2.5 rounded-lg font-bold text-sm transition ${
                      type === "new"
                        ? "bg-brand-green-700 text-white"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                  >
                    كشف جديد
                  </button>
                  <button
                    type="button"
                    onClick={() => setType("followup")}
                    className={`py-2.5 rounded-lg font-bold text-sm transition ${
                      type === "followup"
                        ? "bg-brand-yellow-400 text-brand-green-900"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                  >
                    إعادة
                  </button>
                </div>
              </div>

              {/* اختيار الدكتور */}
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  الدكتور <span className="text-red-500">*</span>
                </label>
                <select
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                >
                  <option value="">— اختر الدكتور —</option>
                  {doctors.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name}
                      {d.specialty ? ` (${d.specialty})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  ملاحظات (اختياري)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={book}
                  disabled={loading}
                  className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                >
                  {loading ? "..." : "تأكيد الحجز"}
                </button>
                <button
                  onClick={() => {
                    setStep("check");
                    setNationalId("");
                    setPatient(null);
                    setErr("");
                  }}
                  className="px-4 py-3 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
                >
                  تغيير
                </button>
              </div>
            </div>
          )}

          {/* الخطوة 3: نجاح */}
          {step === "success" && booking && (
            <div className="space-y-4 text-center">
              <div className="text-5xl">✅</div>
              <p className="text-lg font-bold text-brand-green-900">تم الحجز بنجاح</p>

              <div className="bg-brand-green-50 border-2 border-brand-green-700 rounded-xl p-6">
                <p className="text-xs text-gray-600 mb-1">رقم الكشف</p>
                <p className="text-3xl font-extrabold text-brand-green-900 font-mono">
                  #{booking.visitNumber || "—"}
                </p>
              </div>

              <p className="text-sm text-gray-600">
                يرجى التوجه للعيادة في موعدك.
              </p>

              <div className="text-xs text-gray-500">
                المريض: {booking.patientName || patient?.name || "—"}
              </div>

              <Link
                to="/login"
                className="block w-full py-3 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
              >
                رجوع
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}