import { useEffect, useState, useRef, useMemo } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

const CATEGORY_LABELS = {
  general: "عام",
  food: "إطعام",
  medicine: "أدوية",
  clothes: "ملابس",
  rent: "إيجار",
  utilities: "فواتير",
  education: "تعليم",
  medical: "علاج",
  other: "أخرى",
};

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILES = 10;

/* ============================================================
   🔗 بناء رابط الملف
   - api.defaults.baseURL = "http://host:5000/api"
   - لكن /uploads مش جوه /api → لازم نشيل /api
   ============================================================ */
const API_BASE = (api.defaults?.baseURL || "").replace(/\/$/, "");
const ROOT_BASE = API_BASE.replace(/\/api$/, "");

/* يرجع لينك كامل للمرفق */
const fileUrl = (rel) => {
  if (!rel) return "";
  if (/^https?:\/\//i.test(rel)) return rel;

  let clean = rel.startsWith("/") ? rel.slice(1) : rel;

  /* لو المسار جاي بـ api/uploads/... → نشيل api/ */
  if (clean.startsWith("api/")) clean = clean.slice(4);

  return `${ROOT_BASE}/${clean}`;
};

const isImage = (f) =>
  f.type?.startsWith("image/") ||
  /\.(jpe?g|png|webp|gif)$/i.test(f.name || "");

const isImageUrl = (url) => /\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(url);

/* يرجع امتداد الملف من المسار */
const getExt = (url) => {
  const m = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(url || "");
  return m ? m[1].toLowerCase() : "";
};

/* أيقونة حسب امتداد الملف */
const fileIcon = (url) => {
  const ext = getExt(url);
  if (["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "🖼️";
  if (ext === "pdf") return "📄";
  if (["doc", "docx"].includes(ext)) return "📝";
  if (["xls", "xlsx"].includes(ext)) return "📊";
  return "📎";
};

/* يرجع اسم الملف من المسار */
const fileName = (url) => {
  if (!url) return "";
  const clean = url.split("?")[0];
  const parts = clean.split("/");
  return parts[parts.length - 1] || "";
};

/* يرجع الفولدر (رقم البطاقة أو general) */
const folderName = (url) => {
  if (!url) return "";
  const clean = url.split("?")[0];
  const parts = clean.split("/");
  /* المسار: /uploads/expenses/<folder>/<file> */
  const idx = parts.indexOf("expenses");
  if (idx !== -1 && parts[idx + 1]) return parts[idx + 1];
  return "";
};

export default function Expenses() {
  /* 🆕 نجيب user كمان عشان نحدد هل هو أدمن */
  const { user, hasPermission } = useAuth();

  const canAdd = hasPermission("expenses.create");
  const canDelete = hasPermission("expenses.delete");

  /* 🆕 هل المستخدم أدمن؟
     - بنجرّب كل الطرق الشائعة لتحديد الأدمن
     - لو عندك طريقة تانية في AuthContext عدّلها هنا فقط
  */
  const isAdmin =
    user?.role === "admin" ||
    user?.role === "Admin" ||
    user?.role === "ADMIN" ||
    user?.isAdmin === true ||
    hasPermission?.("admin") === true;

  const [expenses, setExpenses] = useState([]);
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);
  const [boxes, setBoxes] = useState([]);
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);

  /* بحث الحالة */
  const [caseQuery, setCaseQuery] = useState("");

  const [form, setForm] = useState({
    box: "",
    amount: "",
    description: "",
    category: "general",
    case: "",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
  });
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  /* فلاتر */
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filterBox, setFilterBox] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterType, setFilterType] = useState(""); // "" | general | case

  /* مودال عرض المرفقات */
  const [previewExpense, setPreviewExpense] = useState(null);

  const loadBoxes = () =>
    api.get("/boxes").then((r) => setBoxes(r.data || []));

  const loadCases = () =>
    api
      .get("/cases", { params: { q: "" } })
      .then((r) => setCases(Array.isArray(r.data) ? r.data : []))
      .catch(() => setCases([]));

  const loadExpenses = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.append("from", from);
    if (to) p.append("to", to);
    if (filterBox) p.append("box", filterBox);
    if (filterCategory) p.append("category", filterCategory);
    if (filterType) p.append("type", filterType);

    api
      .get(`/expenses?${p}`)
      .then((r) => {
        setExpenses(r.data.expenses || []);
        setTotal(r.data.total || 0);
        setCount(r.data.count || 0);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBoxes();
    loadCases();
  }, []);

  useEffect(() => {
    loadExpenses();
    /* eslint-disable-next-line */
  }, [from, to, filterBox, filterCategory, filterType]);

  /* الحالات المفلترة حسب البحث */
  const filteredCases = useMemo(() => {
    const q = caseQuery.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter((c) => {
      const s = `${c.name || ""} ${c.phone || ""} ${c.nationalId || ""} ${
        c.village || ""
      }`.toLowerCase();
      return s.includes(q);
    });
  }, [cases, caseQuery]);

  const resetForm = (keepBox) => {
    setForm({
      box: keepBox ? form.box : "",
      amount: "",
      description: "",
      category: "general",
      case: "",
      date: new Date().toISOString().slice(0, 10),
      notes: "",
    });
    setFiles([]);
    setCaseQuery("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFilesChange = (e) => {
    setErr("");
    const picked = Array.from(e.target.files || []);

    const tooBig = picked.filter((f) => f.size > MAX_FILE_SIZE);
    if (tooBig.length) {
      setErr(
        `الملفات دي أكبر من 10 ميجا: ${tooBig.map((f) => f.name).join(", ")}`
      );
    }

    const valid = picked.filter((f) => f.size <= MAX_FILE_SIZE);
    const merged = [...files, ...valid].slice(0, MAX_FILES);

    if (merged.length < files.length + valid.length) {
      setErr(`الحد الأقصى ${MAX_FILES} ملفات.`);
    }

    setFiles(merged);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeFile = (idx) => {
    setFiles(files.filter((_, i) => i !== idx));
  };

  const clearAllFiles = () => {
    setFiles([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    if (!form.box) return setErr("اختر الخزنة");
    if (!form.amount || Number(form.amount) <= 0)
      return setErr("أدخل مبلغًا صحيحًا");
    if (!form.description.trim()) return setErr("أدخل وصفًا للمصروف");

    setSaving(true);
    try {
      /* ⚠️ ترتيب الحقول مهم: نرسل case قبل الملفات */
      const fd = new FormData();
      fd.append("box", form.box);
      fd.append("amount", form.amount);
      fd.append("description", form.description);
      fd.append("category", form.category);
      fd.append("date", form.date);
      fd.append("notes", form.notes);
      if (form.case) fd.append("case", form.case);
      files.forEach((f) => fd.append("attachments", f));

      const { data } = await api.post("/expenses", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      /* نعرض المسار اللي اتحفظ فيه الملفات */
      let folderMsg = "";
      if (data.attachments?.length > 0) {
        const folder = folderName(data.attachments[0]);
        folderMsg = folder
          ? ` — الملفات اتحفظت في: uploads/expenses/${folder}/`
          : "";
      }

      setMsg(
        (data.case
          ? `✅ تم تسجيل صرف ${Number(data.amount).toLocaleString()} ج على الحالة: ${data.case.name}`
          : `✅ تم تسجيل مصروف ${Number(data.amount).toLocaleString()} ج من ${data.box?.name}`) +
          folderMsg
      );

      resetForm(true);
      loadExpenses();
      loadBoxes();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحفظ");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id, label) => {
    if (!window.confirm(`حذف المصروف: "${label}"؟`)) return;
    try {
      await api.delete(`/expenses/${id}`);
      loadExpenses();
      loadBoxes();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  const resetFilters = () => {
    setFrom("");
    setTo("");
    setFilterBox("");
    setFilterCategory("");
    setFilterType("");
  };

  /* نسخ المسار للكليب بورد */
  const copyToClipboard = (text) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => setMsg(`📋 تم نسخ المسار: ${text}`))
      .catch(() => setErr("تعذّر النسخ"));
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link to="/" className="text-sm text-brand-green-700 hover:underline">
            ← رجوع للداش بورد
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            المصروفات
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            تسجيل المصروفات من الخزائن — عامة أو على حالة معينة
          </p>
        </div>
      </div>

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

      {/* فورم إضافة مصروف */}
      {canAdd && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-lg font-bold text-brand-green-900">
            تسجيل مصروف جديد
          </h2>

          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-green-900 mb-1">
                  الخزنة <span className="text-red-500">*</span>
                </label>
                <select
                  value={form.box}
                  onChange={(e) => setForm({ ...form, box: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                >
                  <option value="">— اختر —</option>
                  {boxes.map((b) => (
                    <option key={b._id} value={b._id}>
                      {/* 🆕 الرصيد يظهر للأدمن فقط */}
                      {isAdmin
                        ? `${b.name} (رصيد: ${Number(
                            b.currentBalance
                          ).toLocaleString()} ج)`
                        : b.name}
                    </option>
                  ))}
                </select>
                {isAdmin && form.box && (
                  <p className="mt-1 text-[11px] font-bold text-brand-green-700">
                    💰 رصيد الخزنة الحالي:{" "}
                    {Number(
                      boxes.find((b) => b._id === form.box)?.currentBalance || 0
                    ).toLocaleString()}{" "}
                    ج
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-brand-green-900 mb-1">
                  التصنيف
                </label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* اختيار الحالة (اختياري) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-brand-green-900">
                  على حالة معينة (اختياري)
                </label>
                {form.case && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, case: "" })}
                    className="text-xs text-red-600 font-bold hover:underline"
                  >
                    إلغاء الربط بحالة
                  </button>
                )}
              </div>

              {cases.length > 5 && (
                <input
                  type="text"
                  placeholder="ابحث بالاسم / التليفون / رقم البطاقة..."
                  value={caseQuery}
                  onChange={(e) => setCaseQuery(e.target.value)}
                  className="w-full mb-2 px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
                />
              )}

              <select
                value={form.case}
                onChange={(e) => setForm({ ...form, case: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              >
                <option value="">— مصروف عام (بدون حالة) —</option>
                {filteredCases.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} — {c.phone}
                    {c.village ? ` (${c.village})` : ""}
                  </option>
                ))}
              </select>

              {cases.length === 0 && (
                <p className="text-xs text-gray-500 mt-1">
                  مفيش حالات متاحة حاليًا
                </p>
              )}
              {caseQuery && filteredCases.length === 0 && (
                <p className="text-xs text-orange-600 mt-1 font-bold">
                  مفيش نتائج للبحث "{caseQuery}"
                </p>
              )}
              {form.case && (
                <p className="text-xs text-blue-700 mt-1 font-bold">
                  ✓ هيتسجل كصرف على الحالة المختارة — الملفات هتتحفظ في فولدر
                  برقم بطاقتها
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-green-900 mb-1">
                الوصف <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                placeholder="مثال: شراء 10 كراتين رز"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-green-900 mb-1">
                  المبلغ (ج) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="0"
                  value={form.amount}
                  onChange={(e) =>
                    setForm({ ...form, amount: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-brand-green-900 mb-1">
                  التاريخ
                </label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-green-900 mb-1">
                ملاحظات (اختياري)
              </label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              />
            </div>

            {/* المرفقات */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-brand-green-900">
                  مرفقات (صور / PDF / Word / Excel) — حتى {MAX_FILES} ملفات، 10
                  ميجا لكل ملف
                </label>
                {files.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFiles}
                    className="text-xs text-red-600 font-bold hover:underline"
                  >
                    إزالة الكل
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                onChange={handleFilesChange}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 file:mr-3 file:px-3 file:py-1 file:rounded file:border-0 file:bg-brand-green-100 file:text-brand-green-800 file:font-bold"
              />

              {files.length > 0 && (
                <>
                  <p className="text-xs text-gray-500 mt-1">
                    {files.length} / {MAX_FILES} ملف مختار
                  </p>
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {files.map((f, i) => (
                      <div
                        key={i}
                        className="relative border border-gray-200 rounded-lg p-2 bg-gray-50 flex items-center gap-2"
                      >
                        {isImage(f) ? (
                          <img
                            src={URL.createObjectURL(f)}
                            alt={f.name}
                            className="w-10 h-10 object-cover rounded"
                            onLoad={(ev) =>
                              URL.revokeObjectURL(ev.target.src)
                            }
                          />
                        ) : (
                          <div className="w-10 h-10 flex items-center justify-center bg-white rounded text-lg">
                            📄
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xs text-gray-800 truncate font-bold"
                            title={f.name}
                          >
                            {f.name}
                          </p>
                          <p className="text-[10px] text-gray-500">
                            {(f.size / 1024).toFixed(0)} KB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFile(i)}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow"
                          title="إزالة"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
              >
                {saving
                  ? "جاري الحفظ..."
                  : form.case
                  ? `تسجيل صرف على الحالة${
                      files.length ? ` (+${files.length} ملف)` : ""
                    }`
                  : `تسجيل المصروف${
                      files.length ? ` (+${files.length} ملف)` : ""
                    }`}
              </button>

              <button
                type="button"
                onClick={() => resetForm(false)}
                className="px-4 py-2.5 rounded-lg text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
              >
                تفريغ الفورم
              </button>
            </div>
          </form>
        </div>
      )}

      {/* فلاتر */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              من تاريخ
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              الخزنة
            </label>
            <select
              value={filterBox}
              onChange={(e) => setFilterBox(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">الكل</option>
              {boxes.map((b) => (
                <option key={b._id} value={b._id}>
                  {/* 🆕 الفلتر يعرض الاسم فقط — بدون رصيد */}
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              التصنيف
            </label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">الكل</option>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              نوع المصروف
            </label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">الكل</option>
              <option value="general">مصروفات عامة</option>
              <option value="case">على حالات</option>
            </select>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={resetFilters}
            className="px-4 py-2 rounded-lg text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            مسح الفلاتر
          </button>
        </div>
      </div>

      {/* إحصائيات */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="text-xs text-gray-500">عدد المصروفات</p>
          <p className="text-lg font-extrabold text-brand-green-900">{count}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="text-xs text-gray-500">إجمالي المصروفات</p>
          <p className="text-lg font-extrabold text-red-600">
            {Number(total).toLocaleString()} ج
          </p>
        </div>
      </div>

      {/* جدول المصروفات */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : expenses.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد مصروفات في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1000px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="text-right font-bold px-4 py-3">التاريخ</th>
                  <th className="text-right font-bold px-4 py-3">الوصف</th>
                  <th className="text-right font-bold px-4 py-3">الحالة</th>
                  <th className="text-right font-bold px-4 py-3">الخزنة</th>
                  <th className="text-right font-bold px-4 py-3">التصنيف</th>
                  <th className="text-right font-bold px-4 py-3">المبلغ</th>
                  <th className="text-right font-bold px-4 py-3">مرفقات</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e._id} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-600">
                      {new Date(e.date).toLocaleDateString("ar-EG")}
                    </td>
                    <td className="px-4 py-3 font-bold text-brand-green-900">
                      {e.description}
                      {e.notes && (
                        <div className="text-xs text-gray-500 font-normal mt-0.5">
                          {e.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {e.case ? (
                        <Link
                          to={`/cases/${e.case._id}`}
                          className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold hover:underline"
                          title={e.case.phone}
                        >
                          {e.case.name}
                        </Link>
                      ) : (
                        <span className="text-gray-400">عام</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-green-100 text-brand-green-800">
                        {e.box?.name || "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {CATEGORY_LABELS[e.category] || e.category}
                    </td>
                    <td className="px-4 py-3 font-bold text-red-600 whitespace-nowrap">
                      {Number(e.amount).toLocaleString()} ج
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {e.attachments?.length ? (
                        <div className="flex flex-col gap-1">
                          <button
                            onClick={() => setPreviewExpense(e)}
                            className="text-brand-green-700 hover:underline font-bold inline-flex items-center gap-1"
                          >
                            📎 {e.attachments.length} ملف — عرض
                          </button>
                          {e.attachments.slice(0, 2).map((a, i) => (
                            <div key={i} className="flex items-center gap-1">
                              <a
                                href={fileUrl(a)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-brand-green-700 hover:underline text-[10px] truncate max-w-[140px]"
                                title={a}
                              >
                                {fileIcon(a)} {fileName(a)}
                              </a>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(fileUrl(a))}
                                className="text-[10px] text-gray-400 hover:text-gray-600"
                                title="نسخ المسار"
                              >
                                📋
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-left">
                      {canDelete && (
                        <button
                          onClick={() =>
                            remove(
                              e._id,
                              e.case
                                ? `${e.case.name} — ${e.description}`
                                : e.description
                            )
                          }
                          className="text-xs font-bold text-red-600 hover:underline"
                        >
                          حذف
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-brand-green-100 bg-gray-50">
                  <td
                    colSpan={5}
                    className="px-4 py-3 font-bold text-brand-green-900"
                  >
                    الإجمالي
                  </td>
                  <td className="px-4 py-3 font-extrabold text-red-600 whitespace-nowrap">
                    {Number(total).toLocaleString()} ج
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* مودال عرض المرفقات */}
      {previewExpense && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewExpense(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-brand-green-900">
                  مرفقات المصروف
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {previewExpense.description}
                  {previewExpense.case && (
                    <> — الحالة: {previewExpense.case.name}</>
                  )}
                </p>
              </div>
              <button
                onClick={() => setPreviewExpense(null)}
                className="text-gray-500 hover:text-gray-700 text-2xl"
              >
                ×
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-3">
              {previewExpense.attachments?.map((a, i) => {
                const folder = folderName(a);
                return (
                  <div
                    key={i}
                    className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-2"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-lg">{fileIcon(a)}</span>
                      <span className="font-bold text-brand-green-900 text-sm">
                        {fileName(a)}
                      </span>
                      <span className="text-[10px] text-gray-500">
                        ({getExt(a)})
                      </span>
                    </div>

                    {/* المسار الكامل */}
                    <div className="bg-white border border-gray-200 rounded p-2 text-[11px] text-gray-600 font-mono break-all">
                      <div>
                        <span className="text-gray-400">المسار:</span> {a}
                      </div>
                      <div className="mt-1">
                        <span className="text-gray-400">الفولدر:</span>{" "}
                        <span className="text-blue-700 font-bold">
                          uploads/expenses/{folder}/
                        </span>
                      </div>
                      <div className="mt-1">
                        <span className="text-gray-400">الرابط:</span>{" "}
                        <a
                          href={fileUrl(a)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-brand-green-700 hover:underline break-all"
                        >
                          {fileUrl(a)}
                        </a>
                      </div>
                    </div>

                    <div className="flex gap-2 flex-wrap">
                      <a
                        href={fileUrl(a)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-brand-green-700 hover:bg-brand-green-800"
                      >
                        🔗 فتح
                      </a>
                      <button
                        onClick={() => copyToClipboard(fileUrl(a))}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
                      >
                        📋 نسخ الرابط
                      </button>
                      <button
                        onClick={() => copyToClipboard(a)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
                      >
                        📋 نسخ المسار
                      </button>
                    </div>

                    {/* معاينة الصور */}
                    {isImageUrl(a) && (
                      <img
                        src={fileUrl(a)}
                        alt={fileName(a)}
                        className="max-h-40 rounded border border-gray-200"
                        onError={(e) => {
                          e.target.style.display = "none";
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}