import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api from "../api";
import { fileUrl } from "../helpers/fileUrl";

const VILLAGES = ["جصفا", "ميت أبو خالد"];

const MARITAL_STATUSES = {
  single: { male: "أعزب", female: "عزباء" },
  married: { male: "متزوج", female: "متزوجة" },
  divorced: { male: "مطلق", female: "مطلقة" },
  widowed: { male: "أرمل", female: "أرملة" },
};

const NEED_LEVELS = [
  { value: "high", label: "شديد" },
  { value: "medium", label: "متوسط" },
  { value: "low", label: "ضعيف" },
];

/* ============================================================
   Helpers
   ============================================================ */
function digitsOnly(str) {
  return String(str || "").replace(/\D/g, "");
}

function calcAge(birthDateStr) {
  if (!birthDateStr) return null;
  const b = new Date(birthDateStr);
  if (isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  if (age < 0) return null;
  return age;
}

function formatAge(birthDateStr) {
  const age = calcAge(birthDateStr);
  if (age === null) return "";
  if (age === 0) {
    const b = new Date(birthDateStr);
    const now = new Date();
    const months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
    return `${months} شهر`;
  }
  return `${age} سنة`;
}

function toDateInput(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0];
}

/* ============================================================
   مكوّن صف الابن (للتعديل)
   ============================================================ */
function ChildRow({ index, child, onChange, onRemove }) {
  const ageLabel = formatAge(child.birthDate);
  return (
    <div className="p-3 bg-white border border-gray-200 rounded-lg space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold text-brand-green-900">
          {index + 1}. {child.gender === "female" ? "ابنة" : "ابن"}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="text-xs text-red-600 hover:underline font-bold"
        >
          ✕ حذف
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-bold text-brand-green-900 mb-1">
            الاسم <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={child.name || ""}
            onChange={(e) => onChange({ ...child, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-brand-green-900 mb-1">
            الجنس
          </label>
          <select
            value={child.gender || "male"}
            onChange={(e) => onChange({ ...child, gender: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
          >
            <option value="male">ذكر</option>
            <option value="female">أنثى</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-brand-green-900 mb-1">
            رقم البطاقة <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={14}
            value={child.nationalId || ""}
            onChange={(e) =>
              onChange({
                ...child,
                nationalId: digitsOnly(e.target.value).slice(0, 14),
              })
            }
            placeholder="14 رقم"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm font-mono"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-brand-green-900 mb-1">
            تاريخ الميلاد <span className="text-red-500">*</span>
          </label>
          <input
            type="date"
            value={toDateInput(child.birthDate)}
            max={new Date().toISOString().split("T")[0]}
            onChange={(e) => onChange({ ...child, birthDate: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
          />
          {ageLabel && (
            <p className="text-xs text-brand-green-700 mt-1 font-bold">
              🎂 السن: {ageLabel}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   الصفحة الرئيسية
   ============================================================ */
export default function EditCase() {
  const { id } = useParams();
  const nav = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");

  const [form, setForm] = useState({
    name: "",
    phone: "",
    nationalId: "",
    address: "",
    gender: "male",
    maritalStatus: "single",
    spouseName: "",
    spouseNationalId: "",
    childrenCount: 0,
    needLevel: "medium",
    area: "",
    village: "جصفا",
    inClinic: false,
  });

  /* 🆕 حالة الأولاد */
  const [children, setChildren] = useState([]);

  const [areas, setAreas] = useState([]);
  const [newIdCard, setNewIdCard] = useState(null);
  const [newFiles, setNewFiles] = useState([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setLoadErr("");

    api
      .get(`/cases/${id}`)
      .then((r) => {
        if (!mounted) return;
        const c = r.data;
        setData(c);
        
        setForm({
          name: c.name || "",
          phone: c.phone || "",
          nationalId: c.nationalId || "",
          address: c.address || "",
          gender: c.gender || "male",
          maritalStatus: c.maritalStatus || "single",
          spouseName: c.spouseName || "",
          spouseNationalId: c.spouseNationalId || "",
          childrenCount: c.childrenCount || 0,
          needLevel: c.needLevel || "medium",
          area: c.area?._id || c.area || "",
          village: c.village || "جصفا",
          inClinic: !!c.inClinic,
        });

        // 🆕 تحميل الأولاد
        if (Array.isArray(c.children)) {
          setChildren(c.children);
        } else {
          setChildren([]);
        }
      })
      .catch((e) => {
        if (!mounted) return;
        const status = e.response?.status;
        if (status === 403) {
          setLoadErr("ليس لديك صلاحية لعرض هذه الحالة");
        } else if (status === 404) {
          setLoadErr("الحالة غير موجودة");
        } else {
          setLoadErr(e.response?.data?.message || "تعذّر تحميل بيانات الحالة");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    api
      .get("/areas")
      .then((r) => {
        if (mounted) setAreas(Array.isArray(r.data) ? r.data : []);
      })
      .catch(() => {
        if (mounted) setAreas([]);
      });

    return () => {
      mounted = false;
    };
  }, [id]);

  /* لو الحالة الاجتماعية اتغيرت */
  useEffect(() => {
    if (form.maritalStatus === "single") {
      setForm((f) => ({ ...f, spouseName: "", spouseNationalId: "", childrenCount: 0 }));
      setChildren([]);
    } else if (form.maritalStatus !== "married") {
      setForm((f) => ({ ...f, spouseName: "", spouseNationalId: "" }));
    }
  }, [form.maritalStatus]);

  /* 🆕 لما عدد الأولاد يتغير في الفورم → نضبط المصفوفة */
  useEffect(() => {
    const count = Number(form.childrenCount) || 0;
    setChildren((prev) => {
      if (prev.length === count) return prev;
      if (prev.length < count) {
        const added = Array.from({ length: count - prev.length }, () => ({
          name: "",
          nationalId: "",
          birthDate: "",
          gender: "male",
        }));
        return [...prev, ...added];
      }
      return prev.slice(0, count);
    });
  }, [form.childrenCount]);

  const updateChild = (index, newChild) => {
    setChildren((prev) => prev.map((c, i) => (i === index ? newChild : c)));
  };

  const removeChild = (index) => {
    setChildren((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setForm((f) => ({ ...f, childrenCount: next.length }));
      return next;
    });
  };

  /* حفظ البيانات الأساسية + الأولاد */
  const saveInfo = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    if (!form.name.trim()) return setErr("الاسم مطلوب");
    if (!form.phone.trim()) return setErr("التليفون مطلوب");
    if (!form.nationalId.trim()) return setErr("رقم البطاقة مطلوب");
    if (!form.village) return setErr("اختر القرية");
    
    if (form.maritalStatus === "married") {
      if (!form.spouseName.trim()) return setErr("اسم الزوج/الزوجة مطلوب");
      if (digitsOnly(form.spouseNationalId).length !== 14) return setErr("الرقم القومي للزوج/الزوجة لازم 14 رقم");
    }

    const count = Number(form.childrenCount) || 0;
    if (count > 0) {
      for (let i = 0; i < children.length; i++) {
        if (!children[i].name.trim()) return setErr(`اسم الابن رقم ${i + 1} مطلوب`);
        if (digitsOnly(children[i].nationalId).length !== 14) return setErr(`رقم بطاقة الابن رقم ${i + 1} لازم 14 رقم`);
        if (!children[i].birthDate) return setErr(`تاريخ ميلاد الابن رقم ${i + 1} مطلوب`);
      }
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name.trim());
      fd.append("address", form.address.trim());
      fd.append("phone", digitsOnly(form.phone));
      fd.append("nationalId", digitsOnly(form.nationalId));
      fd.append("gender", form.gender);
      fd.append("maritalStatus", form.maritalStatus);
      fd.append("spouseName", form.spouseName.trim());
      fd.append("spouseNationalId", form.maritalStatus === "married" ? digitsOnly(form.spouseNationalId) : "");
      fd.append("childrenCount", String(count));
      // 🆕 إرسال الأولاد
      fd.append("children", JSON.stringify(children));
      
      fd.append("needLevel", form.needLevel);
      fd.append("area", form.area || "");
      fd.append("village", form.village);
      fd.append("inClinic", String(!!form.inClinic));

      const { data: updated } = await api.put(`/cases/${id}`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setData(updated);
      setMsg("تم تحديث البيانات والأولاد ✅");
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحفظ");
    } finally {
      setSaving(false);
    }
  };

  /* رفع ملفات جديدة */
  const uploadFiles = async () => {
    if (!newIdCard && newFiles.length === 0) {
      return setErr("اختر ملفًا واحدًا على الأقل");
    }
    setMsg("");
    setErr("");
    setUploading(true);
    try {
      const fd = new FormData();
      if (newIdCard) fd.append("idCardImage", newIdCard);
      newFiles.forEach((f) => fd.append("otherFiles", f));

      const { data: updated } = await api.post(`/cases/${id}/files`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setData(updated);
      setNewIdCard(null);
      setNewFiles([]);
      document.getElementById("newIdCard").value = "";
      document.getElementById("newFiles").value = "";
      setMsg("تم رفع الملفات ✅");
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الرفع");
    } finally {
      setUploading(false);
    }
  };

  /* حذف ملف */
  const deleteFile = async (filePath) => {
    if (!window.confirm("تأكيد حذف الملف؟")) return;
    setMsg("");
    setErr("");
    try {
      const filename = filePath.split("/").pop();
      const { data: updated } = await api.delete(
        `/cases/${id}/files/${filename}`
      );
      setData(updated);
      setMsg("تم حذف الملف ✅");
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  /* حذف الحالة */
  const deleteCase = async () => {
    if (!window.confirm("حذف الحالة نهائيًا مع كل ملفاتها؟")) return;
    try {
      await api.delete(`/cases/${id}`);
      nav("/cases");
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  if (loading) {
    return (
      <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
    );
  }

  if (loadErr) {
    return (
      <div className="max-w-lg mx-auto text-center py-16 space-y-4">
        <p className="text-5xl">⚠️</p>
        <p className="text-red-500 font-bold text-lg">{loadErr}</p>
        <div className="flex gap-2 justify-center">
          <Link to={`/cases/${id}`} className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100">← رجوع للحالة</Link>
          <Link to="/cases" className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-gray-100 hover:bg-gray-200">قائمة الحالات</Link>
        </div>
      </div>
    );
  }

  if (!data) return <div className="text-center py-16 text-gray-400">جاري التحميل...</div>;

  const showChildrenCount = form.maritalStatus !== "single";
  const showSpouseName = form.maritalStatus === "married";

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <Link to={`/cases/${id}`} className="text-sm text-brand-green-700 hover:underline">← رجوع للتفاصيل</Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">تعديل الحالة</h1>
        </div>
        <button onClick={deleteCase} className="px-4 py-2 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 transition">حذف الحالة</button>
      </div>

      {msg && <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">{msg}</div>}
      {err && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">{err}</div>}

      {/* ===== البيانات الأساسية ===== */}
      <form onSubmit={saveInfo} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="text-lg font-bold text-brand-green-900">البيانات الأساسية</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">الاسم <span className="text-red-500">*</span></label>
            <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50" />
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">التليفون <span className="text-red-500">*</span></label>
            <input type="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: digitsOnly(e.target.value).slice(0, 11) })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50" />
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">رقم البطاقة <span className="text-red-500">*</span></label>
            <input type="text" required maxLength={14} value={form.nationalId} onChange={(e) => setForm({ ...form, nationalId: digitsOnly(e.target.value).slice(0, 14) })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50" />
            <p className="mt-1.5 text-xs text-gray-500">تغيير رقم البطاقة هينقل مجلد الملفات تلقائيًا.</p>
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">القرية <span className="text-red-500">*</span></label>
            <select value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
              {VILLAGES.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">المنطقة</label>
            <select value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
              <option value="">— بدون —</option>
              {areas.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">الجنس <span className="text-red-500">*</span></label>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
              <option value="male">ذكر</option>
              <option value="female">أنثى</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">الحالة الاجتماعية <span className="text-red-500">*</span></label>
            <select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
              {Object.entries(MARITAL_STATUSES).map(([key, labels]) => <option key={key} value={key}>{labels[form.gender]}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">درجة الاحتياج <span className="text-red-500">*</span></label>
            <select value={form.needLevel} onChange={(e) => setForm({ ...form, needLevel: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
              {NEED_LEVELS.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
            </select>
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={!!form.inClinic} onChange={(e) => setForm({ ...form, inClinic: e.target.checked })} className="w-5 h-5 accent-brand-green-700" />
              <span className="text-sm font-bold text-brand-green-900">مسجلة في العيادة</span>
            </label>
          </div>
        </div>

        {/* قسم الزوج/الزوجة والأولاد */}
        {(showSpouseName || showChildrenCount) && (
          <div className="p-4 bg-brand-green-50 rounded-lg border border-brand-green-200 space-y-4 mt-4">
            <h3 className="text-sm font-extrabold text-brand-green-900">
              {form.maritalStatus === "married" && "بيانات الزوج/الزوجة والأولاد"}
              {form.maritalStatus === "divorced" && "بيانات الأولاد"}
              {form.maritalStatus === "widowed" && "بيانات الأولاد"}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {showSpouseName && (
                <>
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">اسم {form.gender === "male" ? "الزوجة" : "الزوج"} <span className="text-red-500">*</span></label>
                    <input type="text" required value={form.spouseName} onChange={(e) => setForm({ ...form, spouseName: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white" />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">الرقم القومي للزوج/الزوجة <span className="text-red-500">*</span></label>
                    <input type="text" maxLength={14} value={form.spouseNationalId} onChange={(e) => setForm({ ...form, spouseNationalId: digitsOnly(e.target.value).slice(0, 14) })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white" />
                  </div>
                </>
              )}
              {showChildrenCount && (
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">عدد الأولاد</label>
                  <input type="number" min="0" max="20" value={form.childrenCount} onChange={(e) => setForm({ ...form, childrenCount: Math.max(0, Number(e.target.value) || 0) })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white" />
                </div>
              )}
            </div>

            {/* 🆕 حقول تعديل الأولاد */}
            {Number(form.childrenCount) > 0 && (
              <div className="space-y-2 mt-4 border-t border-brand-green-200 pt-4">
                <h4 className="text-sm font-extrabold text-brand-green-900">بيانات الأولاد ({children.length}/{form.childrenCount})</h4>
                {children.map((child, idx) => (
                  <ChildRow key={idx} index={idx} child={child} onChange={(c) => updateChild(idx, c)} onRemove={() => removeChild(idx)} />
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-bold text-brand-green-900 mb-1.5">العنوان</label>
          <textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 resize-none" />
        </div>

        <div className="pt-2">
          <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60">
            {saving ? "جاري الحفظ..." : "حفظ البيانات والأولاد"}
          </button>
        </div>
      </form>

      {/* رفع ملفات جديدة */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="text-lg font-bold text-brand-green-900">إضافة ملفات جديدة</h2>
        <div>
          <label className="block text-sm font-bold text-brand-green-900 mb-1.5">صورة بطاقة جديدة (اختياري)</label>
          <input id="newIdCard" type="file" accept="image/*,.pdf" onChange={(e) => setNewIdCard(e.target.files[0] || null)} className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-bold text-brand-green-900 mb-1.5">ملفات أخرى إضافية</label>
          <input id="newFiles" type="file" accept="image/*,.pdf" multiple onChange={(e) => setNewFiles(Array.from(e.target.files))} className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm" />
        </div>
        <button onClick={uploadFiles} disabled={uploading} className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60">
          {uploading ? "جاري الرفع..." : "رفع الملفات"}
        </button>
      </div>

      {/* الملفات الحالية */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="text-lg font-bold text-brand-green-900">الملفات الحالية</h2>
        {!data.idCardImage && data.otherFiles?.length === 0 && <p className="text-sm text-gray-500">لا توجد ملفات</p>}
        {data.idCardImage && (
          <div className="flex items-center gap-3 p-3 border rounded-lg bg-gray-50">
            <img src={fileUrl(data.idCardImage)} alt="" className="w-16 h-16 object-cover rounded" />
            <div className="flex-1">
              <p className="text-sm font-bold text-brand-green-900">صورة البطاقة</p>
              <a href={fileUrl(data.idCardImage)} target="_blank" rel="noreferrer" className="text-xs text-brand-green-700 hover:underline">عرض</a>
            </div>
          </div>
        )}
        {data.otherFiles?.map((f, i) => (
          <div key={i} className="flex items-center gap-3 p-3 border rounded-lg bg-gray-50">
            {/\.(jpg|jpeg|png|webp|gif|bmp|avif)$/i.test(f) ? (
              <img src={fileUrl(f)} alt="" className="w-16 h-16 object-cover rounded" />
            ) : (
              <div className="w-16 h-16 flex items-center justify-center bg-white border rounded text-xl">📄</div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold truncate">{f.split("/").pop()}</p>
              <a href={fileUrl(f)} target="_blank" rel="noreferrer" className="text-xs text-brand-green-700 hover:underline">عرض</a>
            </div>
            <button onClick={() => deleteFile(f)} className="text-xs font-bold text-red-600 hover:text-red-700 px-3 py-1.5 rounded hover:bg-red-50">حذف</button>
          </div>
        ))}
      </div>
    </div>
  );
}