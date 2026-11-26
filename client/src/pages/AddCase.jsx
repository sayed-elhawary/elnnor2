import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";

/* القرى الثابتة */
const VILLAGES = ["جصفا", "ميت أبو خالد"];

/* الحالة الاجتماعية حسب الجنس */
const MARITAL_STATUSES = {
  single: { male: "أعزب", female: "عزباء" },
  married: { male: "متزوج", female: "متزوجة" },
  divorced: { male: "مطلق", female: "مطلقة" },
  widowed: { male: "أرمل", female: "أرملة" },
};

/* درجة الاحتياج */
const NEED_LEVELS = [
  { value: "high", label: "شديد" },
  { value: "medium", label: "متوسط" },
  { value: "low", label: "ضعيف" },
];

/* ============================================================
   helpers
   ============================================================ */

function digitsOnly(str) {
  return String(str || "").replace(/\D/g, "");
}

function isValidPhone(phone) {
  const digits = digitsOnly(phone);
  if (digits.length !== 11) return false;
  if (!digits.startsWith("01")) return false;
  return /^01[0-9]{9}$/.test(digits);
}

function isValidNationalId(nid) {
  const digits = digitsOnly(nid);
  return digits.length === 14 && /^[0-9]{14}$/.test(digits);
}

function phoneError(phone) {
  const digits = digitsOnly(phone);
  if (!digits) return "رقم التليفون مطلوب";
  if (digits.length < 11) return `رقم التليفون لازم 11 رقم (إنت كتبت ${digits.length})`;
  if (digits.length > 11) return `رقم التليفون لازم 11 رقم بالظبط (إنت كتبت ${digits.length})`;
  if (!digits.startsWith("01")) return "رقم التليفون لازم يبدأ بـ 01";
  if (!isValidPhone(digits)) return "رقم التليفون غير صحيح (لازم يبدأ بـ 010/011/012/015)";
  return "";
}

function nationalIdError(nid) {
  const digits = digitsOnly(nid);
  if (!digits) return "رقم البطاقة مطلوب";
  if (digits.length < 14) return `رقم البطاقة لازم 14 رقم (إنت كتبت ${digits.length})`;
  if (digits.length > 14) return `رقم البطاقة لازم 14 رقم بالظبط (إنت كتبت ${digits.length})`;
  if (!isValidNationalId(digits)) return "رقم البطاقة غير صحيح";
  return "";
}

/* 🆕 حساب السن من تاريخ الميلاد */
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

/* 🆕 عرض السن بشكل نصي */
function formatAge(birthDateStr) {
  const age = calcAge(birthDateStr);
  if (age === null) return "";
  if (age === 0) {
    const b = new Date(birthDateStr);
    const now = new Date();
    const months =
      (now.getFullYear() - b.getFullYear()) * 12 +
      (now.getMonth() - b.getMonth());
    return `${months} شهر`;
  }
  return `${age} سنة`;
}

/* ============================================================
   🆕 SearchableSelect
   ============================================================ */
function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "— اختر —",
  emptyOption = null,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  const selectedLabel = useMemo(() => {
    if (!value) return emptyOption || "";
    const found = options.find((o) => String(o.value) === String(value));
    return found ? found.label : "";
  }, [value, options, emptyOption]);

  const displayValue = open ? query : selectedLabel;

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
        setQuery("");
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const handleOpen = () => {
    setOpen(true);
    setQuery("");
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleSelect = (val) => {
    onChange(val);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div
        onClick={handleOpen}
        className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus-within:bg-white focus-within:border-brand-green-500 focus-within:ring-2 focus-within:ring-brand-green-100 transition cursor-pointer flex items-center justify-between gap-2"
      >
        {open ? (
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="اكتب للبحث..."
            className="flex-1 bg-transparent outline-none"
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className={`flex-1 truncate ${
              selectedLabel ? "text-gray-800" : "text-gray-400"
            }`}
          >
            {selectedLabel || emptyOption || placeholder}
          </span>
        )}
        <span className="text-gray-400 text-xs">{open ? "🔍" : "▾"}</span>
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
          {emptyOption && (
            <button
              type="button"
              onClick={() => handleSelect("")}
              className={`w-full text-right px-4 py-2 text-sm hover:bg-brand-green-50 ${
                !value ? "bg-brand-green-100 font-bold" : ""
              }`}
            >
              {emptyOption}
            </button>
          )}

          {filtered.length === 0 && (
            <p className="px-4 py-3 text-sm text-gray-500 text-center">
              لا توجد نتائج لـ "{query}"
            </p>
          )}

          {filtered.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => handleSelect(o.value)}
              className={`w-full text-right px-4 py-2 text-sm hover:bg-brand-green-50 ${
                String(value) === String(o.value)
                  ? "bg-brand-green-100 font-bold"
                  : ""
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   🆕 مكوّن صف الابن/الابنة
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
            value={child.name}
            onChange={(e) => onChange({ ...child, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-brand-green-900 mb-1">
            الجنس
          </label>
          <select
            value={child.gender}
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
            value={child.nationalId}
            onChange={(e) =>
              onChange({
                ...child,
                nationalId: digitsOnly(e.target.value).slice(0, 14),
              })
            }
            placeholder="14 رقم"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm font-mono"
          />
          {child.nationalId && child.nationalId.length !== 14 && (
            <p className="text-xs text-red-600 mt-1">
              لازم 14 رقم (كتبت {child.nationalId.length})
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-brand-green-900 mb-1">
            تاريخ الميلاد <span className="text-red-500">*</span>
          </label>
          <input
            type="date"
            value={child.birthDate}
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
export default function AddCase() {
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
  });

  /* 🆕 مصفوفة الأولاد */
  const [children, setChildren] = useState([]);

  const [areas, setAreas] = useState([]);
  const [idCardImage, setIdCardImage] = useState(null);
  const [otherFiles, setOtherFiles] = useState([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();

  const [fieldErrors, setFieldErrors] = useState({
    phone: "",
    nationalId: "",
    spouseNationalId: "",
  });

  useEffect(() => {
    api.get("/areas").then((r) => setAreas(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (form.maritalStatus === "single") {
      setForm((f) => ({
        ...f,
        spouseName: "",
        spouseNationalId: "",
        childrenCount: 0,
      }));
      setChildren([]);
    } else if (form.maritalStatus !== "married") {
      setForm((f) => ({ ...f, spouseName: "", spouseNationalId: "" }));
    }
  }, [form.maritalStatus]);

  /* 🆕 لما عدد الأولاد يتغير → نضبط طول المصفوفة */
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

  const areaOptions = useMemo(
    () => areas.map((a) => ({ value: a._id, label: a.name })),
    [areas]
  );

  const handlePhoneChange = (e) => {
    const digits = digitsOnly(e.target.value).slice(0, 11);
    setForm({ ...form, phone: digits });
    if (fieldErrors.phone) {
      setFieldErrors({ ...fieldErrors, phone: phoneError(digits) });
    }
  };

  const handleNationalIdChange = (e) => {
    const digits = digitsOnly(e.target.value).slice(0, 14);
    setForm({ ...form, nationalId: digits });
    if (fieldErrors.nationalId) {
      setFieldErrors({ ...fieldErrors, nationalId: nationalIdError(digits) });
    }
  };

  /* 🆕 تغيير الرقم القومي للزوج/الزوجة */
  const handleSpouseNationalIdChange = (e) => {
    const digits = digitsOnly(e.target.value).slice(0, 14);
    setForm({ ...form, spouseNationalId: digits });
    if (fieldErrors.spouseNationalId) {
      setFieldErrors({
        ...fieldErrors,
        spouseNationalId: nationalIdError(digits),
      });
    }
  };

  const handlePhoneBlur = () => {
    setFieldErrors((prev) => ({ ...prev, phone: phoneError(form.phone) }));
  };

  const handleNationalIdBlur = () => {
    setFieldErrors((prev) => ({
      ...prev,
      nationalId: nationalIdError(form.nationalId),
    }));
  };

  /* 🆕 blur للرقم القومي للزوج/الزوجة */
  const handleSpouseNationalIdBlur = () => {
    setFieldErrors((prev) => ({
      ...prev,
      spouseNationalId: nationalIdError(form.spouseNationalId),
    }));
  };

  const handleIdCard = (e) => {
    const file = e.target.files[0];
    setIdCardImage(file || null);
  };

  const handleOtherFiles = (e) => {
    setOtherFiles(Array.from(e.target.files));
  };

  /* 🆕 تحديث صف ابن معين */
  const updateChild = (index, newChild) => {
    setChildren((prev) => prev.map((c, i) => (i === index ? newChild : c)));
  };

  /* 🆕 حذف صف ابن — يقلل childrenCount تلقائيًا */
  const removeChild = (index) => {
    setChildren((prev) => prev.filter((_, i) => i !== index));
    setForm((f) => ({
      ...f,
      childrenCount: Math.max(0, (Number(f.childrenCount) || 0) - 1),
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    const nameErr = form.name.trim() ? "" : "الاسم مطلوب";
    const phoneErrMsg = phoneError(form.phone);
    const nidErrMsg = nationalIdError(form.nationalId);

    if (nameErr) return setErr(nameErr);
    if (phoneErrMsg) {
      setFieldErrors((prev) => ({ ...prev, phone: phoneErrMsg }));
      return setErr(phoneErrMsg);
    }
    if (nidErrMsg) {
      setFieldErrors((prev) => ({ ...prev, nationalId: nidErrMsg }));
      return setErr(nidErrMsg);
    }
    if (!form.village) return setErr("اختر القرية");

    /* 🆕 الزوج/الزوجة: الاسم + الرقم القومي إجباري لو متزوج */
    if (form.maritalStatus === "married") {
      if (!form.spouseName.trim()) {
        return setErr("اسم الزوج/الزوجة مطلوب");
      }
      const spouseNidErr = nationalIdError(form.spouseNationalId);
      if (spouseNidErr) {
        setFieldErrors((prev) => ({
          ...prev,
          spouseNationalId: spouseNidErr,
        }));
        return setErr(`الرقم القومي للزوج/الزوجة: ${spouseNidErr}`);
      }
      if (form.spouseNationalId === form.nationalId) {
        return setErr("الرقم القومي للزوج/الزوجة لا يمكن أن يساوي الرقم القومي للحالة");
      }
    }

    /* 🆕 التحقق من الأولاد */
    const count = Number(form.childrenCount) || 0;
    if (count > 0) {
      if (children.length !== count) {
        return setErr(`عدد الأولاد (${count}) لا يطابق البيانات المدخلة (${children.length})`);
      }
      for (let i = 0; i < children.length; i++) {
        const c = children[i];
        if (!c.name || !c.name.trim()) {
          return setErr(`اسم الابن/الابنة رقم ${i + 1} مطلوب`);
        }
        if (!c.nationalId || !isValidNationalId(c.nationalId)) {
          return setErr(`رقم بطاقة الابن/الابنة رقم ${i + 1} لازم 14 رقم`);
        }
        if (!c.birthDate) {
          return setErr(`تاريخ ميلاد الابن/الابنة رقم ${i + 1} مطلوب`);
        }
      }
      /* منع تكرار الرقم القومي بين الأولاد */
      const ids = children.map((c) => c.nationalId);
      if (new Set(ids).size !== ids.length) {
        return setErr("فيه تكرار في أرقام بطاقة الأولاد");
      }
    }

    if (!idCardImage) return setErr("صورة البطاقة مطلوبة");

    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name.trim());
      fd.append("address", form.address.trim());
      fd.append("phone", digitsOnly(form.phone));
      fd.append("nationalId", digitsOnly(form.nationalId));
      fd.append("gender", form.gender);
      fd.append("maritalStatus", form.maritalStatus);
      fd.append("spouseName", form.spouseName.trim());
      /* 🆕 الرقم القومي للزوج/الزوجة */
      fd.append(
        "spouseNationalId",
        form.maritalStatus === "married"
          ? digitsOnly(form.spouseNationalId)
          : ""
      );
      fd.append("childrenCount", String(count));
      /* 🆕 نرسل الأولاد كـ JSON string */
      fd.append("children", JSON.stringify(children));
      fd.append("needLevel", form.needLevel);
      fd.append("area", form.area || "");
      fd.append("village", form.village);
      fd.append("idCardImage", idCardImage);

      otherFiles.forEach((f) => fd.append("otherFiles", f));

      const { data } = await api.post("/cases", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setMsg(`تم تسجيل الحالة بنجاح ✅ — رقم البطاقة: ${data.nationalId}`);

      setForm({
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
      });
      setChildren([]);
      setFieldErrors({ phone: "", nationalId: "", spouseNationalId: "" });
      setIdCardImage(null);
      setOtherFiles([]);

      document.getElementById("idCardInput").value = "";
      document.getElementById("otherFilesInput").value = "";

      setTimeout(() => nav("/cases"), 1000);
    } catch (e) {
      setErr(e.response?.data?.message || "حدث خطأ أثناء الحفظ");
    } finally {
      setLoading(false);
    }
  };

  const showChildrenCount = form.maritalStatus !== "single";
  const showSpouseName = form.maritalStatus === "married";

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link to="/" className="text-sm text-brand-green-700 hover:underline">
          ← رجوع للداش بورد
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
          تسجيل حالة
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          الصور هتتحفظ في مجلد برقم بطاقة العميل
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-1 bg-brand-yellow-400" />

        <form onSubmit={submit} className="p-6 space-y-5" noValidate>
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

          {/* البيانات الأساسية */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                الاسم <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                التليفون <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                required
                inputMode="numeric"
                value={form.phone}
                onChange={handlePhoneChange}
                onBlur={handlePhoneBlur}
                placeholder="01xxxxxxxxx (11 رقم)"
                maxLength={11}
                className={`w-full px-4 py-2.5 rounded-lg border text-gray-800 focus:outline-none focus:bg-white transition ${
                  fieldErrors.phone
                    ? "border-red-400 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-100"
                    : "border-gray-200 bg-gray-50 focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
                }`}
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                {fieldErrors.phone ? (
                  <p className="text-xs text-red-600 font-bold">
                    ⚠️ {fieldErrors.phone}
                  </p>
                ) : (
                  <p className="text-xs text-gray-500">11 رقم (يبدأ بـ 01)</p>
                )}
                <span
                  className={`text-xs font-bold ${
                    form.phone.length === 11
                      ? "text-brand-green-700"
                      : "text-gray-400"
                  }`}
                >
                  {form.phone.length}/11
                </span>
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                رقم البطاقة <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                value={form.nationalId}
                onChange={handleNationalIdChange}
                onBlur={handleNationalIdBlur}
                placeholder="14 رقم"
                maxLength={14}
                className={`w-full px-4 py-2.5 rounded-lg border text-gray-800 focus:outline-none focus:bg-white transition ${
                  fieldErrors.nationalId
                    ? "border-red-400 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-100"
                    : "border-gray-200 bg-gray-50 focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
                }`}
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                {fieldErrors.nationalId ? (
                  <p className="text-xs text-red-600 font-bold">
                    ⚠️ {fieldErrors.nationalId}
                  </p>
                ) : (
                  <p className="text-xs text-gray-500">
                    الصور هتتحفظ في:{" "}
                    <code>uploads/cases/{"<رقم البطاقة>"}/</code>
                  </p>
                )}
                <span
                  className={`text-xs font-bold ${
                    form.nationalId.length === 14
                      ? "text-brand-green-700"
                      : "text-gray-400"
                  }`}
                >
                  {form.nationalId.length}/14
                </span>
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                القرية <span className="text-red-500">*</span>
              </label>
              <select
                value={form.village}
                onChange={(e) => setForm({ ...form, village: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              >
                {VILLAGES.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          {/* المنطقة + الجنس + الحالة الاجتماعية */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                المنطقة
              </label>
              <SearchableSelect
                options={areaOptions}
                value={form.area}
                onChange={(val) => setForm({ ...form, area: val })}
                placeholder="— اختر منطقة —"
                emptyOption="— بدون —"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                الجنس <span className="text-red-500">*</span>
              </label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              >
                <option value="male">ذكر</option>
                <option value="female">أنثى</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                الحالة الاجتماعية <span className="text-red-500">*</span>
              </label>
              <select
                value={form.maritalStatus}
                onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              >
                {Object.entries(MARITAL_STATUSES).map(([key, labels]) => (
                  <option key={key} value={key}>{labels[form.gender]}</option>
                ))}
              </select>
            </div>
          </div>

          {/* درجة الاحتياج */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              درجة الاحتياج <span className="text-red-500">*</span>
            </label>
            <select
              value={form.needLevel}
              onChange={(e) => setForm({ ...form, needLevel: e.target.value })}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            >
              {NEED_LEVELS.map((n) => (
                <option key={n.value} value={n.value}>{n.label}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-gray-500">
              دايمًا اختار درجة الاحتياج الحقيقية — بتساعدنا نحدد أولويات المساعدة.
            </p>
          </div>

          {/* ===== معلومات الزوج/الزوجة + عدد الأولاد ===== */}
          {(showSpouseName || showChildrenCount) && (
            <div className="p-4 bg-brand-green-50 rounded-lg border border-brand-green-200 space-y-4">
              <h3 className="text-sm font-extrabold text-brand-green-900">
                {form.maritalStatus === "married" && "بيانات الزوج/الزوجة والأولاد"}
                {form.maritalStatus === "divorced" && "بيانات الأولاد"}
                {form.maritalStatus === "widowed" && "بيانات الأولاد"}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {showSpouseName && (
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                      اسم {form.gender === "male" ? "الزوجة" : "الزوج"}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.spouseName}
                      onChange={(e) =>
                        setForm({ ...form, spouseName: e.target.value })
                      }
                      className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white text-gray-800 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                    />
                  </div>
                )}

                {/* 🆕 الرقم القومي للزوج/الزوجة */}
                {showSpouseName && (
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                      الرقم القومي {form.gender === "male" ? "للزوجة" : "للزوج"}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={14}
                      placeholder="14 رقم"
                      value={form.spouseNationalId}
                      onChange={handleSpouseNationalIdChange}
                      onBlur={handleSpouseNationalIdBlur}
                      className={`w-full px-4 py-2.5 rounded-lg border font-mono text-gray-800 focus:outline-none focus:bg-white transition ${
                        fieldErrors.spouseNationalId
                          ? "border-red-400 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-100"
                          : "border-gray-200 bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
                      }`}
                    />
                    <div className="mt-1 flex items-center justify-between gap-2">
                      {fieldErrors.spouseNationalId ? (
                        <p className="text-xs text-red-600 font-bold">
                          ⚠️ {fieldErrors.spouseNationalId}
                        </p>
                      ) : (
                        <p className="text-xs text-gray-500">14 رقم</p>
                      )}
                      <span
                        className={`text-xs font-bold ${
                          form.spouseNationalId.length === 14
                            ? "text-brand-green-700"
                            : "text-gray-400"
                        }`}
                      >
                        {form.spouseNationalId.length}/14
                      </span>
                    </div>
                  </div>
                )}

                {showChildrenCount && (
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                      عدد الأولاد
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      value={form.childrenCount}
                      onChange={(e) => {
                        const v = Math.max(
                          0,
                          Math.min(20, Number(e.target.value) || 0)
                        );
                        setForm({ ...form, childrenCount: v });
                      }}
                      className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white text-gray-800 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      اكتب 0 لو مفيش أولاد. لو كتبت رقم، لازم تدخل بيانات كل ابن.
                    </p>
                  </div>
                )}
              </div>

              {/* 🆕 صفوف الأولاد — إجبارية */}
              {showChildrenCount && Number(form.childrenCount) > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-brand-green-900">
                      بيانات الأولاد ({children.length}/{form.childrenCount})
                    </h4>
                    {children.length === Number(form.childrenCount) && (
                      <span className="text-xs font-bold text-brand-green-700">
                        ✓ مكتمل
                      </span>
                    )}
                  </div>

                  {children.map((child, idx) => (
                    <ChildRow
                      key={idx}
                      index={idx}
                      child={child}
                      onChange={(c) => updateChild(idx, c)}
                      onRemove={() => removeChild(idx)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* العنوان */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              العنوان
            </label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition resize-none"
            />
          </div>

          {/* صورة البطاقة */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              صورة البطاقة <span className="text-red-500">*</span>
            </label>
            <input
              id="idCardInput"
              type="file"
              accept="image/*,.pdf"
              onChange={handleIdCard}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
            />
            {idCardImage && (
              <p className="mt-1.5 text-xs text-brand-green-700">
                ✓ {idCardImage.name} ({(idCardImage.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          {/* ملفات أخرى */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              ملفات أخرى (حتى 10)
            </label>
            <input
              id="otherFilesInput"
              type="file"
              accept="image/*,.pdf"
              multiple
              onChange={handleOtherFiles}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
            />
            {otherFiles.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-gray-600">
                {otherFiles.map((f, i) => (
                  <li key={i}>✓ {f.name} ({(f.size / 1024).toFixed(1)} KB)</li>
                ))}
              </ul>
            )}
          </div>

          {/* الأزرار */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? "جاري الحفظ..." : "حفظ الحالة"}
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