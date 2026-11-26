import { useEffect, useState, useCallback } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api from "../api";
import PrescriptionPrint from "../components/PrescriptionPrint";
import { useAuth } from "../context/AuthContext";

const SERVICE_LABELS = {
  treatment: "علاج",
  lab: "تحليل",
  radiology: "أشعة",
  surgery: "عملية",
};

/* ============================================================
   🆕 helper: يبني URL كامل للصور
   ============================================================ */
const UPLOADS_BASE =
  (import.meta.env.VITE_UPLOADS_URL || "").replace(/\/+$/, "") ||
  (import.meta.env.VITE_API_URL || "").replace(/\/api\/?$/, "") ||
  (import.meta.env.VITE_UPLOADS || "").replace(/\/+$/, "") ||
  (import.meta.env.VITE_API || "").replace(/\/api\/?$/, "") ||
  "";

function getImageUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${UPLOADS_BASE}${clean}`;
}

export default function VisitDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin, hasPermission } = useAuth();

  const canSeeMoney = isAdmin();
  const canDispense = hasPermission("visits.dispense");
  const canEditVisit = hasPermission("visits.create") || isAdmin();
  const canDeleteVisit = isAdmin() || hasPermission("visits.delete");
  const canChangeAttendance = hasPermission("visits.view") || isAdmin();
  const canManageImages = hasPermission("visits.view") || isAdmin();

  const canAddTreatment = isAdmin() || hasPermission("services.treatment");
  const canAddLab = isAdmin() || hasPermission("services.lab");
  const canAddRadiology = isAdmin() || hasPermission("services.radiology");
  const canAddSurgery = isAdmin() || hasPermission("services.surgery");

  const canAddAnyService =
    canAddTreatment || canAddLab || canAddRadiology || canAddSurgery;

  const servicePermissionMap = {
    treatment: canAddTreatment,
    lab: canAddLab,
    radiology: canAddRadiology,
    surgery: canAddSurgery,
  };

  const firstAllowedType =
    ["treatment", "lab", "radiology", "surgery"].find(
      (t) => servicePermissionMap[t]
    ) || "";

  const [data, setData] = useState(null);
  const [boxes, setBoxes] = useState([]);
  const [pharmacies, setPharmacies] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [diagnosis, setDiagnosis] = useState("");
  const [prescription, setPrescription] = useState([]);
  const [doctorId, setDoctorId] = useState("");
  const [complaint, setComplaint] = useState("");
  const [visitFee, setVisitFee] = useState("");
  const [visitType, setVisitType] = useState("new");

  const [serviceForm, setServiceForm] = useState({
    type: firstAllowedType,
    description: "",
    cost: "",
    box: "",
  });
  const [dispenseForm, setDispenseForm] = useState({
    cost: "",
    box: "",
    pharmacy: "",
    note: "",
  });

  /* 🆕 حالة صور الروشتة (متعدد) — قسم مستقل */
  const [imageFiles, setImageFiles] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [uploadingImages, setUploadingImages] = useState(false);

  /* 🆕 Lightbox state */
  const [lightboxIndex, setLightboxIndex] = useState(null);

  const [editingDispense, setEditingDispense] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [visitInfoEditing, setVisitInfoEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [attendanceBusy, setAttendanceBusy] = useState(false);

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [dispensing, setDispensing] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [showPrint, setShowPrint] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get(`/visits/${id}`),
      api.get("/boxes"),
      api.get("/pharmacies"),
      api.get("/doctors").catch(() => ({ data: [] })),
    ])
      .then(([v, b, ph, d]) => {
        setData(v.data);
        setBoxes(b.data || []);
        setPharmacies(ph.data || []);
        setDoctors(Array.isArray(d.data) ? d.data : []);
        setDiagnosis(v.data.visit.diagnosis || "");
        setPrescription(v.data.visit.prescription || []);
        setDoctorId(v.data.visit.doctor?._id || "");
        setComplaint(v.data.visit.complaint || "");
        setVisitFee(v.data.visit.visitFee || "");
        setVisitType(v.data.visit.type || "new");
      })
      .catch((e) => {
        setErr(e.response?.data?.message || "خطأ في تحميل البيانات");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [id]);

  useEffect(() => {
    if (!serviceForm.type && firstAllowedType) {
      setServiceForm((f) => ({ ...f, type: firstAllowedType }));
    }
    // eslint-disable-next-line
  }, [firstAllowedType]);

  /* ✅ حفظ بيانات الكشف */
  const saveVisitInfo = async () => {
    setMsg("");
    setErr("");
    setSavingInfo(true);
    try {
      await api.put(`/visits/${id}/info`, {
        doctor: doctorId || undefined,
        complaint,
        visitFee: Number(visitFee) || 0,
        type: visitType,
      });
      setMsg("✅ تم تحديث بيانات الكشف");
      setVisitInfoEditing(false);
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحفظ");
    } finally {
      setSavingInfo(false);
    }
  };

  const saveVisit = async () => {
    setMsg("");
    setErr("");
    try {
      await api.put(`/visits/${id}`, { diagnosis, prescription });
      setMsg("✅ تم حفظ الروشتة");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ");
    }
  };

  const addPrescriptionRow = () =>
    setPrescription([
      ...prescription,
      { drugName: "", dose: "", duration: "", notes: "" },
    ]);

  const updateRow = (i, k, v) => {
    const c = [...prescription];
    c[i][k] = v;
    setPrescription(c);
  };

  const removeRow = (i) =>
    setPrescription(prescription.filter((_, idx) => idx !== i));

  const addService = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (!serviceForm.type) return setErr("اختر نوع الخدمة");
    if (!serviceForm.cost || Number(serviceForm.cost) <= 0)
      return setErr("أدخل التكلفة");
    if (!serviceForm.box) return setErr("اختر الخزنة");
    try {
      await api.post(`/visits/${id}/services`, serviceForm);
      setServiceForm({
        type: firstAllowedType,
        description: "",
        cost: "",
        box: "",
      });
      setMsg("✅ تم تسجيل الخدمة");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ");
    }
  };

  const deleteService = async (sid) => {
    if (!window.confirm("حذف الخدمة؟")) return;
    try {
      await api.delete(`/visits/${id}/services/${sid}`);
      setMsg("✅ تم حذف الخدمة");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  const deleteVisit = async () => {
    if (
      !window.confirm(
        "🗑️ حذف الكشف نهائيًا؟\n\nسيتم حذف الكشف وكل الخدمات الطبية المرتبطة به، وإلغاء صرف الروشتة إن وجدت."
      )
    )
      return;

    setMsg("");
    setErr("");
    setDeleting(true);
    try {
      await api.delete(`/visits/${id}`);
      navigate("/visits");
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
      setDeleting(false);
    }
  };

  const setAttendance = async (attended) => {
    setMsg("");
    setErr("");
    setAttendanceBusy(true);
    try {
      await api.put(`/visits/${id}/attendance`, { attended });
      setMsg(attended ? "✅ تم تسجيل الحضور" : "↺ تم إلغاء الحضور");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحضور");
    } finally {
      setAttendanceBusy(false);
    }
  };

  const setAbsence = async (absent) => {
    setMsg("");
    setErr("");
    setAttendanceBusy(true);
    try {
      await api.put(`/visits/${id}/absence`, { absent });
      setMsg(absent ? "❌ تم تسجيل الغياب" : "↺ تم إرجاع المريض للدور");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الغياب");
    } finally {
      setAttendanceBusy(false);
    }
  };

  /* ============================================================
     🆕 إدارة صور الروشتة (مستقلة)
     ============================================================ */

  const getExistingImages = (visit) => {
    const arr = Array.isArray(visit?.prescriptionImages)
      ? [...visit.prescriptionImages]
      : [];
    if (visit?.prescriptionImage && !arr.includes(visit.prescriptionImage)) {
      arr.unshift(visit.prescriptionImage);
    }
    return arr;
  };

  const handleImagesChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const existingCount = getExistingImages(data?.visit).length;
    const remaining = 10 - existingCount;
    if (remaining <= 0) {
      setErr("الحد الأقصى 10 صور");
      return;
    }

    const accepted = files.slice(0, remaining);
    const newPreviews = accepted.map((file) => ({
      url: URL.createObjectURL(file),
      name: file.name,
    }));

    setImageFiles((prev) => [...prev, ...accepted]);
    setImagePreviews((prev) => [...prev, ...newPreviews]);
    setErr("");

    e.target.value = "";
  };

  const removeNewImage = (index) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => {
      const copy = [...prev];
      if (copy[index]?.url) URL.revokeObjectURL(copy[index].url);
      return copy.filter((_, i) => i !== index);
    });
  };

  const resetImageState = () => {
    imagePreviews.forEach((p) => {
      if (p.url?.startsWith("blob:")) URL.revokeObjectURL(p.url);
    });
    setImageFiles([]);
    setImagePreviews([]);
  };

  /* رفع الصور للـ backend */
  const uploadImages = async () => {
    if (imageFiles.length === 0) return;

    setUploadingImages(true);
    setMsg("");
    setErr("");
    try {
      const fd = new FormData();
      imageFiles.forEach((file) => {
        fd.append("prescriptionImages", file);
      });

      await api.post(`/visits/${id}/prescription-images`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setMsg(`✅ تم رفع ${imageFiles.length} صورة`);
      resetImageState();
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في رفع الصور");
    } finally {
      setUploadingImages(false);
    }
  };

  /* حذف صورة موجودة من السيرفر */
  const deleteExistingImage = async (imagePath) => {
    if (!window.confirm("حذف هذه الصورة؟")) return;

    setMsg("");
    setErr("");
    try {
      await api.delete(`/visits/${id}/prescription-images`, {
        data: { imagePath },
      });
      setMsg("✅ تم حذف الصورة");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  /* ============================================================
     🆕 صرف الروشتة (مبلغ + خزنة + صيدلية) — مستقل عن الصور
     ============================================================ */

 const dispensePrescription = async (e) => {
  e.preventDefault();
  setMsg("");
  setErr("");

  if (!dispenseForm.cost || Number(dispenseForm.cost) <= 0)
    return setErr("أدخل مبلغ الصرف");
  if (!dispenseForm.box) return setErr("اختر الخزنة");
  if (!dispenseForm.pharmacy) return setErr("اختر الصيدلية");

  setDispensing(true);
  try {
    // ✅ JSON عادي بدل FormData
    await api.post(`/visits/${id}/dispense-prescription`, {
      cost: Number(dispenseForm.cost),
      box: dispenseForm.box,
      pharmacy: dispenseForm.pharmacy,
      note: dispenseForm.note || "",
    });
    setDispenseForm({ cost: "", box: "", pharmacy: "", note: "" });
    setMsg("✅ تم صرف الروشتة");
    load();
  } catch (e) {
    setErr(e.response?.data?.message || "خطأ في الصرف");
  } finally {
    setDispensing(false);
  }
};

  const cancelDispense = async () => {
    if (
      !window.confirm(
        "إلغاء صرف الروشتة؟\n\nسيتم إرجاع المبلغ للخزنة وإزالة الصرف من الحركات."
      )
    )
      return;

    setMsg("");
    setErr("");
    setCancelling(true);
    try {
      await api.post(`/visits/${id}/cancel-prescription`);
      setMsg("✅ تم إلغاء صرف الروشتة وإرجاع المبلغ للخزنة");
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الإلغاء");
    } finally {
      setCancelling(false);
    }
  };

  const updateDispense = async (e) => {
  e.preventDefault();
  setMsg("");
  setErr("");

  if (!dispenseForm.cost || Number(dispenseForm.cost) <= 0)
    return setErr("أدخل مبلغ الصرف");
  if (!dispenseForm.box) return setErr("اختر الخزنة");
  if (!dispenseForm.pharmacy) return setErr("اختر الصيدلية");

  setDispensing(true);
  try {
    // ✅ JSON عادي بدل FormData
    await api.put(`/visits/${id}/dispense-prescription`, {
      cost: Number(dispenseForm.cost),
      box: dispenseForm.box,
      pharmacy: dispenseForm.pharmacy,
      note: dispenseForm.note || "",
    });
    setMsg("✅ تم تحديث صرف الروشتة");
    setEditingDispense(false);
    setDispenseForm({ cost: "", box: "", pharmacy: "", note: "" });
    load();
  } catch (e) {
    setErr(e.response?.data?.message || "خطأ في التحديث");
  } finally {
    setDispensing(false);
  }
};

  /* ============================================================
     🆕 Lightbox handlers
     ============================================================ */
  const openLightbox = useCallback((idx) => {
    setLightboxIndex(idx);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null);
  }, []);

  const nextImage = useCallback((total) => {
    setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % total));
  }, []);

  const prevImage = useCallback((total) => {
    setLightboxIndex((prev) =>
      prev === null ? null : (prev - 1 + total) % total
    );
  }, []);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const total = getExistingImages(data?.visit).length;
    const onKey = (e) => {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowRight") nextImage(total);
      else if (e.key === "ArrowLeft") prevImage(total);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [lightboxIndex, data, closeLightbox, nextImage, prevImage]);

  if (loading || !data) {
    return (
      <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
    );
  }

  const { visit, services } = data;
  const isDispensed = visit.prescriptionStatus === "dispensed";
  const isScheduled = visit.visitStatus === "scheduled";
  const existingImages = getExistingImages(visit);

  return (
    <>
      {showPrint && (
        <PrescriptionPrint visit={visit} onClose={() => setShowPrint(false)} />
      )}

      {/* 🆕 Lightbox Modal */}
      {lightboxIndex !== null && existingImages.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={closeLightbox}
        >
          <button
            onClick={closeLightbox}
            className="absolute top-4 right-4 w-12 h-12 rounded-full bg-white/20 hover:bg-white/30 text-white text-2xl font-bold flex items-center justify-center z-10"
            title="إغلاق (Esc)"
          >
            ✕
          </button>

          {existingImages.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                prevImage(existingImages.length);
              }}
              className="absolute right-2 md:right-6 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/20 hover:bg-white/30 text-white text-2xl font-bold flex items-center justify-center z-10"
              title="السابق (←)"
            >
              ›
            </button>
          )}

          {existingImages.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                nextImage(existingImages.length);
              }}
              className="absolute left-2 md:left-6 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/20 hover:bg-white/30 text-white text-2xl font-bold flex items-center justify-center z-10"
              title="التالي (→)"
            >
              ‹
            </button>
          )}

          <img
            src={getImageUrl(existingImages[lightboxIndex])}
            alt={`صورة الروشتة ${lightboxIndex + 1}`}
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />

          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/60 text-white px-4 py-2 rounded-full text-sm font-bold">
            {lightboxIndex + 1} / {existingImages.length}
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to="/visits"
              className="text-sm text-brand-green-700 hover:underline"
            >
              ← رجوع للكشوف
            </Link>
            <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
              كشف #{visit.visitNumber}
            </h1>
            <p className="text-sm text-gray-500">
              {new Date(visit.date).toLocaleDateString("ar-EG")} —{" "}
              {visit.type === "followup" ? "إعادة" : "كشف جديد"}
              {visit.attended && (
                <span className="mr-2 px-2 py-0.5 rounded text-xs font-bold bg-brand-green-100 text-brand-green-800">
                  ✅ حاضر
                </span>
              )}
              {visit.absent && (
                <span className="mr-2 px-2 py-0.5 rounded text-xs font-bold bg-red-100 text-red-700">
                  ❌ مش موجود
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowPrint(true)}
              className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
            >
              🖨️ طباعة الروشتة
            </button>

            {isScheduled && canChangeAttendance && (
              <>
                {!visit.attended && (
                  <button
                    onClick={() => setAttendance(true)}
                    disabled={attendanceBusy}
                    className="px-4 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 disabled:opacity-60"
                  >
                    ✅ حاضر
                  </button>
                )}
                {visit.attended && (
                  <button
                    onClick={() => setAttendance(false)}
                    disabled={attendanceBusy}
                    className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-60"
                  >
                    ↺ إلغاء الحضور
                  </button>
                )}
                {!visit.absent && (
                  <button
                    onClick={() => setAbsence(true)}
                    disabled={attendanceBusy}
                    className="px-4 py-2.5 rounded-lg font-bold text-red-700 bg-red-100 hover:bg-red-200 disabled:opacity-60"
                  >
                    ❌ مش موجود
                  </button>
                )}
                {visit.absent && (
                  <button
                    onClick={() => setAbsence(false)}
                    disabled={attendanceBusy}
                    className="px-4 py-2.5 rounded-lg font-bold text-brand-green-700 bg-brand-green-50 hover:bg-brand-green-100 disabled:opacity-60"
                  >
                    ↺ رجّعه للدور
                  </button>
                )}
              </>
            )}

            {canDeleteVisit && (
              <button
                onClick={deleteVisit}
                disabled={deleting}
                className="px-4 py-2.5 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? "⏳ جاري الحذف..." : "🗑️ حذف الكشف"}
              </button>
            )}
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

        {/* بيانات الكشف */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-brand-green-900">
              بيانات الكشف
            </h2>
            {canEditVisit && !visitInfoEditing && (
              <button
                onClick={() => setVisitInfoEditing(true)}
                className="text-xs font-bold text-brand-green-700 hover:underline"
              >
                ✏️ تعديل
              </button>
            )}
          </div>

          {!visitInfoEditing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Info
                label="المريض"
                value={visit.patient?.name}
                link={`/cases/${visit.patient?._id}`}
              />
              <Info label="التليفون" value={visit.patient?.phone} />
              <Info label="الدكتور" value={visit.doctor?.name} />
              <Info
                label="نوع الكشف"
                value={visit.type === "followup" ? "إعادة" : "كشف جديد"}
              />
              {canSeeMoney && (
                <Info
                  label="الرسوم"
                  value={`${Number(visit.visitFee || 0).toLocaleString()} ج`}
                />
              )}
              {visit.complaint && (
                <Info label="شكوى المريض" value={visit.complaint} wide />
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    الدكتور
                  </label>
                  <select
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    <option value="">— اختر —</option>
                    {doctors.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name}
                        {d.specialty ? ` — ${d.specialty}` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    نوع الكشف
                  </label>
                  <select
                    value={visitType}
                    onChange={(e) => setVisitType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    <option value="new">كشف جديد</option>
                    <option value="followup">إعادة</option>
                  </select>
                </div>

                {canSeeMoney && (
                  <div>
                    <label className="block text-xs font-bold text-brand-green-900 mb-1">
                      الرسوم (ج)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={visitFee}
                      onChange={(e) => setVisitFee(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    شكوى المريض
                  </label>
                  <input
                    type="text"
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={saveVisitInfo}
                  disabled={savingInfo}
                  className="px-5 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                >
                  {savingInfo ? "جاري الحفظ..." : "حفظ البيانات"}
                </button>
                <button
                  onClick={() => {
                    setVisitInfoEditing(false);
                    setDoctorId(visit.doctor?._id || "");
                    setComplaint(visit.complaint || "");
                    setVisitFee(visit.visitFee || "");
                    setVisitType(visit.type || "new");
                  }}
                  className="px-5 py-2 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>

        {/* التشخيص + الروشتة */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-lg font-bold text-brand-green-900">
            التشخيص والروشتة
          </h2>

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              التشخيص
            </label>
            <textarea
              rows={2}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 resize-none"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="block text-sm font-bold text-brand-green-900">
                الأدوية (اختياري)
              </label>
              <button
                type="button"
                onClick={addPrescriptionRow}
                className="text-sm font-bold text-brand-green-700 hover:underline"
              >
                + إضافة دواء
              </button>
            </div>

            {prescription.length === 0 && (
              <p className="text-sm text-gray-500 py-2">
                لا يوجد أدوية — يمكنك رفع صورة الروشتة مباشرة بدون إضافة أدوية
              </p>
            )}

            <div className="space-y-2">
              {prescription.map((p, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_120px_120px_auto] gap-2"
                >
                  <input
                    placeholder="اسم الدواء"
                    value={p.drugName}
                    onChange={(e) => updateRow(i, "drugName", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                  <input
                    placeholder="الجرعة"
                    value={p.dose}
                    onChange={(e) => updateRow(i, "dose", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                  <input
                    placeholder="المدة"
                    value={p.duration}
                    onChange={(e) => updateRow(i, "duration", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(i)}
                    className="px-3 py-2 rounded-lg text-red-600 bg-red-50 hover:bg-red-100"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={saveVisit}
            className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
          >
            حفظ الروشتة
          </button>
        </div>

                {/* 🆕 قسم صور الروشتة (مستقل — يظهر دائمًا) */}
        {canManageImages && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-brand-green-900">
                📷 صور الروشتة ({existingImages.length})
              </h2>
            </div>

            <p className="text-sm text-gray-600">
              يمكنك رفع صور الروشتة هنا حتى لو لم تضف أدوية. الصور تُحفظ
              مباشرة على السيرفر.
            </p>

            {/* عرض الصور الموجودة */}
            {existingImages.length > 0 ? (
              <div>
                <p className="text-xs text-gray-600 mb-2">
                  الصور المحفوظة (اضغط للتكبير، أو ✕ للحذف):
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {existingImages.map((src, idx) => (
                    <div key={idx} className="relative group">
                      <button
                        type="button"
                        onClick={() => openLightbox(idx)}
                        className="block w-full focus:outline-none focus:ring-2 focus:ring-brand-green-500 rounded-lg overflow-hidden"
                      >
                        <img
                          src={getImageUrl(src)}
                          alt={`صورة الروشتة ${idx + 1}`}
                          className="w-full h-32 object-cover group-hover:scale-105 transition-transform border border-brand-green-200 rounded-lg"
                          loading="lazy"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteExistingImage(src)}
                        className="absolute top-1 left-1 w-7 h-7 rounded-full bg-red-600 text-white font-bold text-sm hover:bg-red-700 z-10"
                        title="حذف الصورة"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-500 text-center py-4">
                لا توجد صور محفوظة بعد
              </p>
            )}

            {/* رفع صور جديدة */}
            <div className="border-t pt-3 space-y-3">
              <label className="block text-sm font-bold text-brand-green-900">
                ➕ رفع صور جديدة
              </label>

              {/* معاينة الصور المختارة */}
              {imagePreviews.length > 0 && (
                <div>
                  <p className="text-xs text-gray-600 mb-2">
                    صور جاهزة للرفع ({imagePreviews.length}):
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {imagePreviews.map((p, idx) => (
                      <div key={idx} className="relative group">
                        <img
                          src={p.url}
                          alt={p.name}
                          className="w-full h-32 object-cover rounded-lg border border-brand-green-300"
                        />
                        <button
                          type="button"
                          onClick={() => removeNewImage(idx)}
                          className="absolute top-1 left-1 w-7 h-7 rounded-full bg-red-600 text-white font-bold text-sm hover:bg-red-700 z-10"
                          title="حذف من القائمة"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleImagesChange}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-brand-green-700 file:text-white file:font-bold"
                />
                <p className="text-xs text-gray-500 mt-1">
                  يمكنك اختيار أكثر من صورة (حد أقصى 10 صور إجمالًا — 5MB لكل
                  صورة)
                </p>
              </div>

              {imageFiles.length > 0 && (
                <button
                  onClick={uploadImages}
                  disabled={uploadingImages}
                  className="px-6 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 disabled:opacity-60"
                >
                  {uploadingImages
                    ? "⏳ جاري الرفع..."
                    : `⬆️ رفع ${imageFiles.length} صورة`}
                </button>
              )}
            </div>
          </div>
        )}

        {/* صرف الروشتة — بس للمبلغ والخزنة والصيدلية (الصور في قسم منفصل) */}
        {canDispense && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-brand-green-900">
                💊 صرف الروشتة
              </h2>
              {isDispensed && !editingDispense && (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setEditingDispense(true);
                      setDispenseForm({
                        cost: visit.prescriptionCost || "",
                        box: visit.prescriptionBox?._id || "",
                        pharmacy: visit.prescriptionPharmacy?._id || "",
                        note: visit.prescriptionNote || "",
                      });
                    }}
                    className="text-xs font-bold text-brand-green-700 hover:underline"
                  >
                    ✏️ تعديل
                  </button>
                  <button
                    onClick={cancelDispense}
                    disabled={cancelling}
                    className="text-xs font-bold text-red-600 hover:underline disabled:opacity-50"
                  >
                    {cancelling ? "⏳..." : "🗑️ إلغاء الصرف"}
                  </button>
                </div>
              )}
            </div>

            {/* عرض حالة الصرف (وضع القراءة) */}
            {isDispensed && !editingDispense && (
              <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 p-4 space-y-1">
                <p className="font-bold text-brand-green-800">
                  ✅ الروشتة مصروفة
                </p>
                {canSeeMoney && (
                  <>
                    <p className="text-sm text-brand-green-900 mt-1">
                      المبلغ:{" "}
                      <b>
                        {Number(visit.prescriptionCost).toLocaleString()} ج
                      </b>{" "}
                      — من خزنة: <b>{visit.prescriptionBox?.name || "—"}</b>
                    </p>
                    {visit.prescriptionPharmacy?.name && (
                      <p className="text-sm text-brand-green-900">
                        🏥 الصيدلية: <b>{visit.prescriptionPharmacy.name}</b>
                        {visit.prescriptionPharmacy.phone &&
                          ` — ${visit.prescriptionPharmacy.phone}`}
                      </p>
                    )}
                  </>
                )}
                {visit.prescriptionDispensedAt && (
                  <p className="text-xs text-gray-600 mt-1">
                    بتاريخ:{" "}
                    {new Date(
                      visit.prescriptionDispensedAt
                    ).toLocaleDateString("ar-EG")}
                  </p>
                )}
                {visit.prescriptionNote && (
                  <p className="text-xs text-gray-600 mt-1">
                    ملاحظة: {visit.prescriptionNote}
                  </p>
                )}
              </div>
            )}

            {/* فورم التعديل */}
            {isDispensed && editingDispense && (
              <form
                onSubmit={updateDispense}
                className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end"
              >
                <div>
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    مبلغ الصرف (ج)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={dispenseForm.cost}
                    onChange={(e) =>
                      setDispenseForm({ ...dispenseForm, cost: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    من خزنة
                  </label>
                  <select
                    value={dispenseForm.box}
                    onChange={(e) =>
                      setDispenseForm({ ...dispenseForm, box: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    <option value="">— اختر —</option>
                    {boxes.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                        {canSeeMoney
                          ? ` (${Number(b.currentBalance).toLocaleString()} ج)`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    الصيدلية
                  </label>
                  <select
                    value={dispenseForm.pharmacy}
                    onChange={(e) =>
                      setDispenseForm({
                        ...dispenseForm,
                        pharmacy: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    <option value="">— اختر —</option>
                    {pharmacies.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name}
                        {p.phone ? ` — ${p.phone}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={dispensing}
                    className="px-5 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                  >
                    {dispensing ? "..." : "حفظ"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDispense(false);
                      setDispenseForm({
                        cost: "",
                        box: "",
                        pharmacy: "",
                        note: "",
                      });
                    }}
                    className="px-4 py-2 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
                  >
                    إلغاء
                  </button>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-bold text-brand-green-900 mb-1">
                    ملاحظة
                  </label>
                  <input
                    type="text"
                    value={dispenseForm.note}
                    onChange={(e) =>
                      setDispenseForm({ ...dispenseForm, note: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                </div>
              </form>
            )}

            {/* فورم الصرف الجديد */}
            {!isDispensed && (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">
                  🟡 الروشتة معلقة. بعد ما الصيدلي يصرف العلاج ويبلغك، سجّل
                  المبلغ والخزنة هنا.
                </p>

                <form
                  onSubmit={dispensePrescription}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-brand-green-900 mb-1">
                      مبلغ الصرف (ج)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={dispenseForm.cost}
                      onChange={(e) =>
                        setDispenseForm({
                          ...dispenseForm,
                          cost: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-brand-green-900 mb-1">
                      من خزنة
                    </label>
                    <select
                      value={dispenseForm.box}
                      onChange={(e) =>
                        setDispenseForm({
                          ...dispenseForm,
                          box: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                    >
                      <option value="">— اختر —</option>
                      {boxes.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.name}
                          {canSeeMoney
                            ? ` (${Number(
                                b.currentBalance
                              ).toLocaleString()} ج)`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-brand-green-900 mb-1">
                      الصيدلية
                    </label>
                    <select
                      value={dispenseForm.pharmacy}
                      onChange={(e) =>
                        setDispenseForm({
                          ...dispenseForm,
                          pharmacy: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                    >
                      <option value="">— اختر —</option>
                      {pharmacies.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                          {p.phone ? ` — ${p.phone}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={dispensing}
                    className="px-5 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                  >
                    {dispensing ? "..." : "تأكيد الصرف"}
                  </button>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-bold text-brand-green-900 mb-1">
                      ملاحظة (اختياري)
                    </label>
                    <input
                      type="text"
                      value={dispenseForm.note}
                      onChange={(e) =>
                        setDispenseForm({
                          ...dispenseForm,
                          note: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                    />
                  </div>
                </form>

                {pharmacies.length === 0 && (
                  <p className="text-xs text-gray-500">
                    لا توجد صيدليات مسجلة.{" "}
                    <Link
                      to="/pharmacies"
                      className="text-brand-green-700 font-bold hover:underline"
                    >
                      أضِف صيدلية أولًا
                    </Link>
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* رسالة عدم وجود صلاحية للصرف */}
        {!canDispense && (
          <div className="rounded-lg bg-brand-yellow-50 border border-brand-yellow-200 p-4">
            <p className="text-sm text-brand-green-900">
              🟡 ليس لديك صلاحية الصرف — تواصل مع الأدمن.
            </p>
          </div>
        )}

        {/* الخدمات الطبية */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-lg font-bold text-brand-green-900">
            الخدمات الطبية (علاج / تحاليل / أشعة / عمليات)
          </h2>

          {canAddAnyService ? (
            <form
              onSubmit={addService}
              className="grid grid-cols-1 sm:grid-cols-[140px_1fr_120px_1fr_auto] gap-2 items-end"
            >
              <select
                value={serviceForm.type}
                onChange={(e) =>
                  setServiceForm({ ...serviceForm, type: e.target.value })
                }
                className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              >
                {canAddTreatment && <option value="treatment">علاج</option>}
                {canAddLab && <option value="lab">تحليل</option>}
                {canAddRadiology && <option value="radiology">أشعة</option>}
                {canAddSurgery && <option value="surgery">عملية</option>}
              </select>
              <input
                placeholder="الوصف"
                value={serviceForm.description}
                onChange={(e) =>
                  setServiceForm({
                    ...serviceForm,
                    description: e.target.value,
                  })
                }
                className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              />
              <input
                type="number"
                placeholder="التكلفة"
                value={serviceForm.cost}
                onChange={(e) =>
                  setServiceForm({ ...serviceForm, cost: e.target.value })
                }
                className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              />
              <select
                value={serviceForm.box}
                onChange={(e) =>
                  setServiceForm({ ...serviceForm, box: e.target.value })
                }
                className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
              >
                <option value="">— خزنة —</option>
                {boxes.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                    {canSeeMoney
                      ? ` (${Number(b.currentBalance).toLocaleString()} ج)`
                      : ""}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
              >
                إضافة
              </button>
            </form>
          ) : (
            <div className="rounded-lg bg-gray-50 border border-gray-200 p-4 text-sm text-gray-600">
              ℹ️ ليس لديك صلاحية لإضافة خدمات طبية — تواصل مع الأدمن.
            </div>
          )}

          {services.length > 0 && (
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-sm min-w-[500px]">
                <thead className="bg-brand-green-50 text-brand-green-900">
                  <tr>
                    <th className="text-right font-bold px-3 py-2">النوع</th>
                    <th className="text-right font-bold px-3 py-2">الوصف</th>
                    {canSeeMoney && (
                      <th className="text-right font-bold px-3 py-2">
                        التكلفة
                      </th>
                    )}
                    {canSeeMoney && (
                      <th className="text-right font-bold px-3 py-2">الخزنة</th>
                    )}
                    {canSeeMoney && <th className="px-3 py-2"></th>}
                  </tr>
                </thead>
                <tbody>
                  {services.map((s) => (
                    <tr key={s._id} className="border-t">
                      <td className="px-3 py-2">
                        <span className="px-2 py-1 rounded text-xs font-bold bg-brand-green-100 text-brand-green-800">
                          {SERVICE_LABELS[s.type]}
                        </span>
                      </td>
                      <td className="px-3 py-2">{s.description || "—"}</td>
                      {canSeeMoney && (
                        <td className="px-3 py-2 font-bold text-red-600">
                          {Number(s.cost).toLocaleString()} ج
                        </td>
                      )}
                      {canSeeMoney && (
                        <td className="px-3 py-2">{s.box?.name}</td>
                      )}
                      {canSeeMoney && (
                        <td className="px-3 py-2 text-left">
                          <button
                            onClick={() => deleteService(s._id)}
                            className="text-xs font-bold text-red-600 hover:underline"
                          >
                            حذف
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Info({ label, value, link, wide }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      {link ? (
        <Link
          to={link}
          className="font-bold text-brand-green-700 hover:underline"
        >
          {value}
        </Link>
      ) : (
        <p className="font-bold text-brand-green-900">{value}</p>
      )}
    </div>
  );
}