import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api";

export default function AddBox() {
  const [name, setName] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setMsg(""); setErr("");

    const cleanName = name.trim();
    if (!cleanName) {
      setErr("اسم الخزنة مطلوب");
      return;
    }

    setLoading(true);
    try {
      await api.post("/boxes", {
        name: cleanName,
        openingBalance: Number(openingBalance) || 0,
      });
      setMsg("تمت إضافة الخزنة بنجاح ✅");
      setTimeout(() => nav("/"), 900);
    } catch (e) {
      const backendMsg = e.response?.data?.message || "";
      const isDup = e.response?.status === 400 && /duplicate|E11000/i.test(backendMsg);
      setErr(
        isDup
          ? "اسم الخزنة موجود بالفعل — اختر اسمًا آخر"
          : backendMsg || "حدث خطأ أثناء الحفظ"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">

      {/* Header */}
      <div>
        <Link to="/" className="text-sm text-brand-green-700 hover:underline">
          ← رجوع للداش بورد
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
          إضافة خزنة
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          أنشئ خزنة جديدة لتخصيص التبرعات لوجه معين
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-1 bg-brand-yellow-400" />

        <form onSubmit={submit} className="p-6 space-y-5">

          {msg && (
            <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
              {err}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              اسم الخزنة <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="مثال: تجهيز عرايس / إطعام / عيادات"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
            <p className="mt-1.5 text-xs text-gray-500">
              الاسم لازم يكون فريد — لو موجود قبل كده هيرجع خطأ
            </p>
          </div>

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              المبلغ الافتتاحي (ج)
            </label>
            <input
              type="number"
              min="0"
              placeholder="0"
              value={openingBalance}
              onChange={e => setOpeningBalance(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
            <p className="mt-1.5 text-xs text-gray-500">
              اختياري — لو الخزنة هتبدأ برصيد موجود مسبقًا
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? "جاري الحفظ..." : "حفظ الخزنة"}
            </button>
            <Link
              to="/"
              className="flex-1 py-3 rounded-lg font-bold text-center text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
            >
              إلغاء
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}