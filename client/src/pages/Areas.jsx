import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

export default function Areas() {
  const { isAdmin, hasPermission } = useAuth();
  const canEdit = isAdmin() || hasPermission("areas.edit");

  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", description: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  const load = () => {
    setLoading(true);
    api.get("/areas").then((r) => setAreas(r.data)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const reset = () => {
    setForm({ name: "", description: "" });
    setEditing(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg(""); setErr("");
    if (!form.name.trim()) return setErr("اسم المنطقة مطلوب");

    setSaving(true);
    try {
      if (editing) {
        await api.put(`/areas/${editing}`, form);
        setMsg("✅ تم تحديث المنطقة");
      } else {
        await api.post("/areas", form);
        setMsg("✅ تم إضافة المنطقة");
      }
      reset();
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ");
    } finally {
      setSaving(false);
    }
  };

  const edit = (a) => {
    setEditing(a._id);
    setForm({ name: a.name, description: a.description || "" });
  };

  const remove = async (a) => {
    if (!window.confirm(`حذف المنطقة "${a.name}"؟`)) return;
    setMsg(""); setErr("");
    try {
      await api.delete(`/areas/${a._id}`);
      setMsg(`✅ تم حذف ${a.name}`);
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  const filtered = areas.filter(
    (a) => !search || a.name.includes(search) || (a.description || "").includes(search)
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link to="/" className="text-sm text-brand-green-700 hover:underline">
            ← رجوع للداش بورد
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            إدارة المناطق
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {areas.length} منطقة
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <input
            type="text"
            placeholder="🔍 ابحث..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
          />
        </div>
      </div>

      {/* رسائل */}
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

      {/* فورم إضافة/تعديل */}
      {canEdit && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-lg font-bold text-brand-green-900">
            {editing ? "✏️ تعديل منطقة" : "➕ إضافة منطقة جديدة"}
          </h2>

          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-green-900 mb-1">
                  اسم المنطقة <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="مثال: جصفا"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-green-900 mb-1">
                  الوصف (اختياري)
                </label>
                <input
                  type="text"
                  placeholder="مثال: القرية الأم"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
              >
                {saving ? "جاري الحفظ..." : editing ? "تحديث" : "إضافة"}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={reset}
                  className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
                >
                  إلغاء
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* قائمة المناطق */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center">
          <p className="text-4xl mb-3">📍</p>
          <p className="text-gray-500">
            {search ? "لا توجد نتائج مطابقة" : "لا توجد مناطق بعد"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filtered.map((a) => (
            <div
              key={a._id}
              className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition overflow-hidden"
            >
              <div className="h-1 bg-brand-yellow-400" />
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-brand-green-100 text-brand-green-800 flex items-center justify-center text-lg shrink-0">
                      📍
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-brand-green-900 truncate">
                        {a.name}
                      </h3>
                      {a.description && (
                        <p className="text-xs text-gray-500 truncate">{a.description}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-1 rounded bg-brand-green-50 text-brand-green-900 font-bold">
                    {a.casesCount} حالة
                  </span>
                  {a.manager?.username && (
                    <span className="px-2 py-1 rounded bg-blue-50 text-blue-700">
                      👤 {a.manager.username}
                    </span>
                  )}
                </div>

                {canEdit && (
                  <div className="flex gap-2 pt-2 border-t border-gray-100">
                    <button
                      onClick={() => edit(a)}
                      className="flex-1 py-2 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
                    >
                      ✏️ تعديل
                    </button>
                    <button
                      onClick={() => remove(a)}
                      className="flex-1 py-2 rounded-lg text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 transition"
                    >
                      🗑️ حذف
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}