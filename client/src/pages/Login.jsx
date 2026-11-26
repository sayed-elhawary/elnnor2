import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import logo from "../../logo.png";

export default function Login() {
  const { login, rememberedUsername } = useAuth();

  // ✅ ابدأ بقيمة اليوزرنيم المحفوظ (لو موجود)
  const [username, setUsername] = useState(rememberedUsername || "");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(true); // ✅ افتراضيًا محفوظ

  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/login", { username, password });

      // ✅ مرّر rememberMe للـ login
      login(data.token, data.user, rememberMe);

      // لو المستخدم اختار عدم الحفظ → امسح اليوزرنيم المحفوظ
      if (!rememberMe) {
        localStorage.removeItem("rememberedUsername");
      }

      nav("/");
    } catch (e) {
      setErr(e.response?.data?.message || "بيانات الدخول غير صحيحة");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-brand-green-900 bg-[radial-gradient(ellipse_at_top_right,_var(--color-brand-green-700),_var(--color-brand-green-900)_60%)]">

      <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl overflow-hidden">

        <div className="h-1.5 bg-brand-yellow-400" />

        <div className="p-8">

          <div className="flex flex-col items-center mb-8">
            <div className="w-24 h-24 rounded-full overflow-hidden ring-4 ring-brand-yellow-400/50 shadow">
              <img src={logo} alt="شعار المؤسسة" className="w-full h-full object-contain p-1 bg-white" />
            </div>
            <h1 className="mt-5 text-xl sm:text-2xl font-extrabold text-brand-green-900 text-center leading-tight">
              مؤسسة النور الخيرية
            </h1>
            <p className="text-sm text-brand-green-700 font-bold text-center mt-1">
              بجصفا
            </p>
          </div>

          {err && (
            <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 text-center">
              {err}
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                اسم المستخدم
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="admin"
                autoComplete="username"
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                كلمة المرور
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              />
            </div>

            {/* ✅ خيار تذكر اسم المستخدم */}
            <div className="flex items-center gap-2">
              <input
                id="rememberMe"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 accent-brand-green-700 cursor-pointer"
              />
              <label htmlFor="rememberMe" className="text-sm text-gray-700 cursor-pointer select-none">
                تذكر اسم المستخدم
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? "جاري الدخول..." : "دخول"}
            </button>
          </form>

          {/* حجز داخلي */}
          <div className="mt-6 pt-6 border-t border-gray-100 space-y-2">
            <p className="text-xs text-center text-gray-500 mb-2">
              ليس لديك حساب إداري؟
            </p>

            <Link
              to="/booking"
              className="block w-full py-3 rounded-lg font-extrabold text-center text-white bg-brand-green-700 hover:bg-brand-green-800 transition shadow-sm"
            >
              🩺 حجز كشف / إعادة
            </Link>

            <p className="text-xs text-center text-gray-400 mt-1">
              أدخل رقمك القومي لحجز موعد
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}