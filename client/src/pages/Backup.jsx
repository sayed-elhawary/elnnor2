import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import api from "../api";

/* ============ توقيت مصر الحقيقي ============ */
const CAIRO_TZ = "Africa/Cairo";

/* الحد الأقصى للرفع (لازم يطابق السيرفر) */
const MAX_UPLOAD_GB = 50;

/**
 * يعرض التاريخ والوقت بتوقيت القاهرة
 */
function formatCairoDateTime(date) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: CAIRO_TZ,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(date));
}

/**
 * الوقت النسبي
 */
function formatRelativeCairo(date) {
  if (!date) return "";
  const now = new Date();
  const diff = now - new Date(date);
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return "الآن";
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  if (hours < 24) return `منذ ${hours} ساعة`;
  if (days < 30) return `منذ ${days} يوم`;
  return formatCairoDateTime(date);
}

/**
 * تنسيق الحجم (KB/MB/GB)
 */
function formatSize(bytes) {
  if (!bytes || bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`;
}

/**
 * تنسيق المدة
 */
function formatWait(sec) {
  if (sec < 60) return `${sec} ث`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m} د${s > 0 ? ` ${s} ث` : ""}`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h} س${mm > 0 ? ` ${mm} د` : ""}`;
}

/**
 * تنسيق السرعة
 */
function formatSpeed(bytesPerSec) {
  if (!bytesPerSec || bytesPerSec <= 0) return "";
  return `${formatSize(bytesPerSec)}/ث`;
}

export default function Backup() {
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState("");
  const [uploading, setUploading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [showClearModal, setShowClearModal] = useState(false);

  /* عدّادات ثواني */
  const [creatingSeconds, setCreatingSeconds] = useState(0);
  const [restoringSeconds, setRestoringSeconds] = useState(0);
  const [uploadingSeconds, setUploadingSeconds] = useState(0);

  /* 🆕 progress bar للرفع */
  const [uploadProgress, setUploadProgress] = useState(0); // 0-100
  const [uploadLoaded, setUploadLoaded] = useState(0); // bytes
  const [uploadTotal, setUploadTotal] = useState(0); // bytes
  const [uploadSpeed, setUploadSpeed] = useState(0); // bytes/sec
  const [uploadStartTime, setUploadStartTime] = useState(null);

  /* توقيت مصر الحالي */
  const [cairoNow, setCairoNow] = useState(new Date());

  /* 🆕 معلومات مساحة السيرفر (اختياري — لو ضفت endpoint) */
  const [serverInfo, setServerInfo] = useState(null);

  const fileInputRef = useRef(null);

  /* تحديث ساعة مصر كل ثانية */
  useEffect(() => {
    const interval = setInterval(() => setCairoNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  /* عدّاد أثناء الإنشاء */
  useEffect(() => {
    if (!creating) {
      setCreatingSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setCreatingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [creating]);

  /* عدّاد أثناء الاستعادة */
  useEffect(() => {
    if (!restoring) {
      setRestoringSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setRestoringSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [restoring]);

  /* عدّاد أثناء الرفع */
  useEffect(() => {
    if (!uploading) {
      setUploadingSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setUploadingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [uploading]);

  const load = () => {
    setLoading(true);
    api
      .get("/backup")
      .then((r) => setBackups(r.data))
      .catch((e) => console.error("🔴 Load backups error:", e.response || e))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  /* ============================================================
     📦 إنشاء نسخة — بدون حد للوقت (السيرفر بيحدد)
     ============================================================ */
  const createBackup = async () => {
    setMsg("");
    setErr("");
    setCreating(true);

    try {
      const { data } = await api.post("/backup/create", null, {
        /* 🆕 60 دقيقة — كفاية لأي حجم */
        timeout: 60 * 60 * 1000,
      });

      setMsg(
        `✅ تم إنشاء نسخة: ${data.filename} (${data.sizeMB} MB) — ${
          data.createdAtEgypt || formatCairoDateTime(new Date())
        }`
      );
      load();
    } catch (e) {
      console.error("🔴 Backup Create Error:", e.response || e);
      const status = e.response?.status;
      const serverMsg = e.response?.data?.message;
      const isTimeout =
        e.code === "ECONNABORTED" ||
        e.message?.toLowerCase().includes("timeout");

      if (isTimeout) {
        setErr(
          `⏱️ العملية خدت وقت أطول من 60 دقيقة — قد تكون اكتملت في السيرفر. اضغط "🔄 تحديث" وشوف لو النسخة ظهرت.`
        );
        load();
      } else if (!e.response) {
        setErr("تعذر الاتصال بالسيرفر.");
      } else if (status === 401) {
        setErr("جلستك منتهية. سجّل خروج ودخول تاني.");
      } else if (status === 403) {
        setErr("ليس لديك صلاحية (أدمن فقط).");
      } else if (status === 500) {
        setErr(`خطأ في السيرفر: ${serverMsg || "تفاصيل في التيرمنال"}`);
      } else {
        setErr(`خطأ (${status}): ${serverMsg || e.message}`);
      }
    } finally {
      setCreating(false);
    }
  };

  /* ============================================================
     ⬇️ تنزيل نسخة — بدعم الملفات الكبيرة
     ============================================================ */
  const download = async (filename, sizeMB) => {
    setMsg("");
    setErr("");
    const sizeLabel = sizeMB ? ` (${sizeMB} MB)` : "";
    if (
      sizeMB &&
      Number(sizeMB) > 100 &&
      !window.confirm(
        `الملف حجمه ${sizeMB} MB — التنزيل قد ياخد وقت. هل تريد المتابعة؟`
      )
    )
      return;

    try {
      const response = await api.get(`/backup/download/${filename}`, {
        responseType: "blob",
        /* 🆕 60 دقيقة للتنزيل */
        timeout: 60 * 60 * 1000,
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      setMsg(`✅ تم تنزيل: ${filename}${sizeLabel}`);
    } catch (e) {
      console.error("🔴 Download Error:", e.response || e);
      const isTimeout =
        e.code === "ECONNABORTED" ||
        e.message?.toLowerCase().includes("timeout");
      if (isTimeout) {
        setErr("⏱️ التنزيل خد وقت طويل — جرّب تاني أو نزّل من السيرفر مباشرة.");
      } else {
        setErr("فشل تنزيل الملف — قد تكون جلستك منتهية.");
      }
    }
  };

  const remove = async (filename) => {
    if (!window.confirm(`حذف النسخة ${filename}؟`)) return;
    setMsg("");
    setErr("");
    try {
      await api.delete(`/backup/${filename}`);
      setMsg(`✅ تم حذف: ${filename}`);
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  /* ============================================================
     ↩️ استعادة — بدون حد للوقت
     ============================================================ */
  const restore = async (filename) => {
    if (
      !window.confirm(
        `⚠️ استعادة النسخة ${filename}؟\n\nسيتم استبدال البيانات الحالية بالكامل. هل أنت متأكد؟`
      )
    )
      return;

    setMsg("");
    setErr("");
    setRestoring(filename);

    try {
      const { data } = await api.post(`/backup/restore/${filename}`, null, {
        timeout: 60 * 60 * 1000,
      });
      const rollback = data.safetyBackup
        ? `\n💾 نسخة أمان: ${data.safetyBackup}`
        : "";
      setMsg(
        `✅ تم الاستعادة بنجاح. اضغط F5 لتحديث الصفحة.${rollback}`
      );
      load();
    } catch (e) {
      const isTimeout =
        e.code === "ECONNABORTED" ||
        e.message?.toLowerCase().includes("timeout");
      if (isTimeout) {
        setErr(
          `⏱️ الاستعادة خدت وقت طويل — قد تكون اكتملت. اضغط F5 لتحديث.`
        );
      } else {
        setErr(e.response?.data?.message || "خطأ في الاستعادة");
      }
    } finally {
      setRestoring("");
    }
  };

  /* ============================================================
     📂 رفع ملف للاستعادة — بدعم progress bar
     - timeout: 0 (بدون حد)
     - onUploadProgress: بيحدث النسبة والحجم والسرعة
     ============================================================ */
  const uploadRestore = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    /* التحقق من الصيغة */
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setErr("الملف لازم يكون .zip");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    /* التحقق من الحجم */
    const maxBytes = MAX_UPLOAD_GB * 1024 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErr(
        `الملف حجمه ${formatSize(file.size)} — الحد الأقصى ${MAX_UPLOAD_GB} GB`
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    /* تأكيد */
    if (
      !window.confirm(
        `⚠️ استعادة من الملف: ${file.name}\nالحجم: ${formatSize(
          file.size
        )}\n\nسيتم استبدال البيانات الحالية بالكامل. هل أنت متأكد؟`
      )
    ) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setMsg("");
    setErr("");
    setUploading(true);
    setUploadProgress(0);
    setUploadLoaded(0);
    setUploadTotal(file.size);
    setUploadSpeed(0);
    setUploadStartTime(Date.now());

    try {
      const formData = new FormData();
      formData.append("file", file);

      const { data } = await api.post("/backup/restore-upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        /* 🆕 بدون حد — السيرفر بيدير الوقت */
        timeout: 0,
        /* 🆕 progress */
        onUploadProgress: (e) => {
          const loaded = e.loaded || 0;
          const total = e.total || file.size;
          const percent = total > 0 ? Math.round((loaded * 100) / total) : 0;
          setUploadProgress(percent);
          setUploadLoaded(loaded);
          setUploadTotal(total);

          /* حساب السرعة */
          if (uploadStartTime) {
            const elapsed = (Date.now() - uploadStartTime) / 1000;
            if (elapsed > 0.5) {
              setUploadSpeed(loaded / elapsed);
            }
          }
        },
      });

      const rollback = data.safetyBackup
        ? `\n💾 نسخة أمان: ${data.safetyBackup}`
        : "";
      setMsg(
        `✅ تم الاستعادة بنجاح من ${file.name}\n${rollback}\nاضغط F5 لتحديث الصفحة.`
      );
      load();
    } catch (e) {
      console.error("🔴 Upload Restore Error:", e.response || e);

      const isTimeout =
        e.code === "ECONNABORTED" ||
        e.message?.toLowerCase().includes("timeout");
      const isNetwork = !e.response;
      const is413 = e.response?.status === 413;

      if (isTimeout) {
        setErr(
          `⏱️ الرفع/الاستعادة خدت وقت طويل — قد تكون اكتملت. اضغط F5.`
        );
      } else if (is413) {
        setErr(
          `الملف أكبر من الحد المسموح على السيرفر (${MAX_UPLOAD_GB} GB).`
        );
      } else if (isNetwork) {
        setErr(
          "الاتصال بالسيرفر اتقطع. لو الملف كبير، جرّب ارفعه على دفعات أو استخدم الشبكة المحلية."
        );
      } else {
        setErr(e.response?.data?.message || "خطأ في رفع الملف");
      }
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadLoaded(0);
      setUploadTotal(0);
      setUploadSpeed(0);
      setUploadStartTime(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  /* ============================================================
     🗑️ حذف كل البيانات
     ============================================================ */
  const clearAll = async () => {
    setMsg("");
    setErr("");
    if (confirmText !== "DELETE_ALL_DATA") {
      setErr("اكتب DELETE_ALL_DATA للتأكيد");
      return;
    }
    setClearing(true);
    try {
      const { data } = await api.post(
        "/backup/clear-all",
        { confirm: "DELETE_ALL_DATA" },
        { timeout: 60 * 60 * 1000 }
      );
      setMsg(`✅ تم حذف جميع البيانات. نسخة أمان: ${data.safetyBackup}`);
      setShowClearModal(false);
      setConfirmText("");
      load();
    } catch (e) {
      const isTimeout =
        e.code === "ECONNABORTED" ||
        e.message?.toLowerCase().includes("timeout");
      if (isTimeout) {
        setErr("⏱️ العملية خدت وقت طويل — قد تكون اكتملت. اضغط F5.");
      } else {
        setErr(e.response?.data?.message || "خطأ في الحذف");
      }
    } finally {
      setClearing(false);
    }
  };

  /* تنسيق الساعة الحالية */
  const cairoTime = new Intl.DateTimeFormat("ar-EG", {
    timeZone: CAIRO_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(cairoNow);

  const cairoDate = new Intl.DateTimeFormat("ar-EG", {
    timeZone: CAIRO_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(cairoNow);

  /* تقدير الوقت المتبقي */
  const uploadEta =
    uploadSpeed > 0 && uploadTotal > 0
      ? Math.round((uploadTotal - uploadLoaded) / uploadSpeed)
      : 0;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <Link to="/" className="text-sm text-brand-green-700 hover:underline">
          ← رجوع للداش بورد
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
          النسخ الاحتياطي
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          نسخ احتياطي يومي تلقائي + نسخ يدوي
        </p>
      </div>

      {/* ═══ ساعة مصر الحية ═══ */}
      <div className="bg-gradient-to-l from-brand-green-50 to-brand-yellow-50 border-2 border-brand-green-200 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="text-3xl">🕒</div>
          <div>
            <p className="text-xs text-gray-600 font-bold">
              توقيت مصر (القاهرة)
            </p>
            <p
              className="text-2xl font-extrabold text-brand-green-900 font-mono"
              dir="ltr"
            >
              {cairoTime}
            </p>
            <p className="text-xs text-gray-500">{cairoDate}</p>
          </div>
        </div>
        <div className="text-xs text-gray-400 text-center sm:text-left">
          <p>🌐 مصدر التوقيت: Africa/Cairo</p>
          <p>🌍 يتم جلبه من النظام — دقيق دائمًا</p>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5 whitespace-pre-line">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 whitespace-pre-line">
          {err}
        </div>
      )}

      {/* أزرار الإجراءات */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          onClick={createBackup}
          disabled={creating}
          className="py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60 relative"
        >
          {creating ? (
            <span className="flex items-center justify-center gap-2">
              <span className="inline-block w-4 h-4 border-2 border-brand-green-900 border-t-transparent rounded-full animate-spin" />
              جاري الإنشاء... ({formatWait(creatingSeconds)})
            </span>
          ) : (
            "📦 إنشاء نسخة الآن"
          )}
        </button>

        <button
          onClick={() => setShowClearModal(true)}
          disabled={creating || clearing || uploading}
          className="py-3 rounded-lg font-extrabold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
        >
          🗑️ حذف جميع البيانات
        </button>
      </div>

      {/* تنبيه لطيف أثناء الإنشاء */}
      {creating && creatingSeconds > 10 && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-2.5">
          ⏳ العملية جارية... (قد تأخذ وقت حسب حجم البيانات).
          <br />
          <span className="text-xs">لا تقفل الصفحة — العملية هتكمل تلقائيًا.</span>
        </div>
      )}

      {/* ═══ استعادة من ملف مرفوع ═══ */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <h2 className="font-bold text-brand-green-900">
          استعادة من ملف على الجهاز
        </h2>
        <p className="text-xs text-gray-500">
          ارفع ملف نسخة احتياطية (.zip) من جهازك، هيتم استبدال البيانات
          الحالية. يدعم ملفات حتى {MAX_UPLOAD_GB} GB.
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip"
          onChange={uploadRestore}
          disabled={uploading || creating || clearing}
          className="hidden"
          id="restore-upload-input"
        />

        <label
          htmlFor="restore-upload-input"
          className={`inline-flex items-center justify-center w-full py-3 rounded-lg font-extrabold cursor-pointer transition ${
            uploading
              ? "bg-gray-200 text-gray-500 cursor-not-allowed"
              : "bg-yellow-500 text-white hover:bg-yellow-600"
          }`}
        >
          {uploading
            ? `⏳ جاري الرفع ${uploadProgress}% — ${formatWait(uploadingSeconds)}`
            : "📂 رفع ملف للاستعادة"}
        </label>

        {/* 🆕 Progress bar تفصيلي */}
        {uploading && (
          <div className="space-y-2 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            {/* شريط التقدم */}
            <div className="relative w-full h-4 bg-yellow-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-yellow-600 transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
              <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">
                {uploadProgress}%
              </div>
            </div>

            {/* تفاصيل */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-yellow-900">
              <div>
                <span className="font-bold">المرفوع:</span>
                <br />
                {formatSize(uploadLoaded)}
              </div>
              <div>
                <span className="font-bold">الإجمالي:</span>
                <br />
                {formatSize(uploadTotal)}
              </div>
              <div>
                <span className="font-bold">السرعة:</span>
                <br />
                {formatSpeed(uploadSpeed) || "—"}
              </div>
              <div>
                <span className="font-bold">المتبقي:</span>
                <br />
                {uploadEta > 0 ? formatWait(uploadEta) : "—"}
              </div>
            </div>

            <p className="text-[10px] text-yellow-800 text-center">
              ⚠️ لا تقفل الصفحة أثناء الرفع — قد يستغرق وقتًا طويلًا حسب حجم
              الملف وسرعة الاتصال.
            </p>
          </div>
        )}

        <p className="text-xs text-gray-400 text-center">
          الحد الأقصى: {MAX_UPLOAD_GB} GB — الصيغة: .zip
        </p>
      </div>

      {/* معلومات */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-900">
        <p className="font-bold mb-1">ℹ️ معلومة</p>
        <p>
          يتم إنشاء نسخة تلقائيًا كل يوم الساعة <b>2:00 صباحًا</b> بتوقيت
          القاهرة.
        </p>
        <p>
          يتم الاحتفاظ بآخر <b>30 نسخة</b> فقط، ويتم حذف الأقدم تلقائيًا.
        </p>
        <p className="mt-2 text-xs">
          💡 <b>نصيحة:</b> الملفات الكبيرة (10GB+) قد تحتاج سرعة إنترنت عالية.
          تأكد من توفر مساحة كافية على السيرفر (3× حجم الملف).
        </p>
      </div>

      {/* جدول النسخ */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : backups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد نسخ احتياطية بعد
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center justify-between">
            <h2 className="font-bold text-brand-green-900">
              النسخ المتاحة ({backups.length})
            </h2>
            <button
              onClick={load}
              className="text-xs font-bold text-brand-green-700 hover:underline"
            >
              🔄 تحديث
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[600px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="text-right font-bold px-4 py-3">
                    التاريخ والوقت (القاهرة)
                  </th>
                  <th className="text-right font-bold px-4 py-3">الاسم</th>
                  <th className="text-right font-bold px-4 py-3">الحجم</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.filename} className="border-t hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-600">
                      <p className="font-bold text-brand-green-900">
                        {formatCairoDateTime(b.createdAt)}
                      </p>
                      <p className="text-gray-400 mt-0.5">
                        {formatRelativeCairo(b.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {b.filename}
                    </td>
                    <td className="px-4 py-3 font-bold">{b.sizeMB} MB</td>
                    <td className="px-4 py-3 text-left">
                      <div className="flex gap-2 justify-end flex-wrap">
                        <button
                          onClick={() => download(b.filename, b.sizeMB)}
                          disabled={uploading || creating || clearing}
                          className="text-xs font-bold text-brand-green-700 hover:underline disabled:opacity-50"
                        >
                          ⬇️ تنزيل
                        </button>
                        <button
                          onClick={() => restore(b.filename)}
                          disabled={
                            restoring === b.filename ||
                            creating ||
                            clearing ||
                            uploading
                          }
                          className="text-xs font-bold text-yellow-700 hover:underline disabled:opacity-50"
                        >
                          {restoring === b.filename
                            ? `⏳ (${formatWait(restoringSeconds)})`
                            : "↩️ استعادة"}
                        </button>
                        <button
                          onClick={() => remove(b.filename)}
                          disabled={
                            creating || clearing || !!restoring || uploading
                          }
                          className="text-xs font-bold text-red-600 hover:underline disabled:opacity-50"
                        >
                          🗑️ حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal تأكيد الحذف */}
      {showClearModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4">
            <h2 className="text-xl font-extrabold text-red-600">⚠️ تحذير</h2>
            <p className="text-sm text-gray-700">
              هذه العملية ستحذف <b>جميع البيانات</b> من النظام:
            </p>
            <ul className="text-xs text-gray-600 list-disc pr-5 space-y-1">
              <li>كل الحالات</li>
              <li>كل التبرعات والتحويلات</li>
              <li>كل الخزائن</li>
              <li>كل الكشوف الطبية</li>
              <li>كل الملفات المرفوعة</li>
            </ul>
            <p className="text-sm text-gray-700">
              ✅ سيتم إنشاء <b>نسخة احتياطية تلقائية</b> قبل الحذف (للأمان).
            </p>
            <p className="text-sm text-gray-700">
              ❌ لن يتم حذف <b>المستخدمين</b> (لحماية الأدمن).
            </p>
            <div>
              <label className="block text-sm font-bold text-red-600 mb-1">
                اكتب{" "}
                <code className="bg-red-100 px-2 py-0.5 rounded">
                  DELETE_ALL_DATA
                </code>{" "}
                للتأكيد:
              </label>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg border-2 border-red-300 bg-red-50"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={clearAll}
                disabled={
                  confirmText !== "DELETE_ALL_DATA" || clearing || creating
                }
                className="flex-1 py-2.5 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {clearing ? "⏳ جاري الحذف..." : "🗑️ حذف الكل"}
              </button>
              <button
                onClick={() => {
                  setShowClearModal(false);
                  setConfirmText("");
                }}
                disabled={clearing}
                className="flex-1 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}