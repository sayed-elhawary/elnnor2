import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

export default function Pharmacies() {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "", address: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = () => {
    setLoading(true);
    api.get("/pharmacies").then((r) => setList(r.data)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const reset = () => { setForm({ name: "", phone: "", address: "" }); setEditing(null); };

  const submit = async (e) => {
    e.preventDefault();
    setMsg(""); setErr("");
    if (!form.name.trim()) return setErr("اسم الصيدلية مطلوب");

    try {
      if (editing) {
        await api.put(`/pharmacies/${editing}`, form);
        setMsg("تم التحديث ✅");
      } else {
        await api.post("/pharmacies", form);
        setMsg("تم الإضافة ✅");
      }
      reset(); load();
    } catch (e) { setErr(e.response?.data?.message || "خطأ"); }
  };

  const edit = (p) => {
    setEditing(p._id);
    setForm({ name: p.name, phone: p.phone || "", address: p.address || "" });
  };

  const remove = async (id) => {
    if (!window.confirm("حذف الصيدلية؟")) return;
    await api.delete(`/pharmacies/${id}`);
    load();
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <Link to="/" className="text-sm text-brand-green-700 hover:underline">← رجوع للداش بورد</Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">الصيدليات</h1>
      </div>

      {msg && <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">{msg}</div>}
      {err && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">{err}</div>}

      <form onSubmit={submit} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="text-lg font-bold text-brand-green-900">{editing ? "تعديل صيدلية" : "إضافة صيدلية"}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input placeholder="الاسم" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50" />
          <input placeholder="التليفون" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50" />
          <input placeholder="العنوان" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50" />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300">{editing ? "تحديث" : "إضافة"}</button>
          {editing && <button type="button" onClick={reset} className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100">إلغاء</button>}
        </div>
      </form>

      {loading ? <div className="text-center py-16 text-gray-400">جاري التحميل...</div> :
       list.length === 0 ? <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">لا توجد صيدليات</div> :
       <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {list.map((p) => (
          <div key={p._id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <h3 className="font-extrabold text-brand-green-900">{p.name}</h3>
            {p.phone && <p className="text-sm text-gray-600 mt-2">📞 {p.phone}</p>}
            {p.address && <p className="text-xs text-gray-500 mt-1">{p.address}</p>}
            <div className="flex gap-2 mt-4">
              <button onClick={() => edit(p)} className="flex-1 py-1.5 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100">تعديل</button>
              <button onClick={() => remove(p._id)} className="flex-1 py-1.5 rounded-lg text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100">حذف</button>
            </div>
          </div>
        ))}
      </div>}
    </div>
  );
}