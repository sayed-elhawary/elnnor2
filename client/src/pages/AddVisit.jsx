import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import logo from "../../logo.png";

export default function AddVisit() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAdmin, hasPermission } = useAuth();

  const canManagePatients = isAdmin() || hasPermission("clinicPatients.edit");

  const [doctors, setDoctors] = useState([]);

  /* ===== التبويب: "list" | "new" | "manage" ===== */
  const [patientTab, setPatientTab] = useState("list");

  /* ===== قائمة المرضى ===== */
  const [query, setQuery] = useState("");
  const [patients, setPatients] = useState([]);
  const [loadingPatients, setLoadingPatients] = useState(false);

  /* ===== إضافة مريض جديد ===== */
  const [newPatient, setNewPatient] = useState({
    name: "",
    nationalId: "",
    phone: "",
    address: "",
  });
  const [savingPatient, setSavingPatient] = useState(false);
  const [idCardFile, setIdCardFile] = useState(null);

  /* ===== المريض المختار ===== */
  const [patient, setPatient] = useState(null);

  /* ===== بيانات الكشف ===== */
  const [doctor, setDoctor] = useState("");
  const [type, setType] = useState("new");
  const [visitFee, setVisitFee] = useState("");
  const [complaint, setComplaint] = useState("");
  const [appointmentId, setAppointmentId] = useState("");

  /* ===== 🆕 تعديل مريض ===== */
  const [editingPatient, setEditingPatient] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    nationalId: "",
    phone: "",
    address: "",
    isActive: true,
  });
  const [editFile, setEditFile] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  /* ===== رسائل ===== */
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  /* ===== 🆕 بيانات الريسيت ===== */
  const [receipt, setReceipt] = useState(null);

  const presetPatientId = searchParams.get("patient");
  const presetAppointmentId = searchParams.get("appointment");
  const presetType = searchParams.get("type");

  /* تحميل الدكاترة */
  useEffect(() => {
    api.get("/doctors").then((r) => setDoctors(r.data)).catch(() => {});
  }, []);

  /* تحميل مرضى العيادة */
  const loadPatients = (q = "", activeOnly = false) => {
    setLoadingPatients(true);
    const p = new URLSearchParams();
    if (q) p.append("q", q);
    if (activeOnly) p.append("active", "true");

    api
      .get(`/clinic-patients?${p.toString()}`)
      .then((r) => setPatients(r.data))
      .catch(() => setPatients([]))
      .finally(() => setLoadingPatients(false));
  };

  useEffect(() => {
    loadPatients("", patientTab === "list");
    /* eslint-disable-next-line */
  }, [patientTab]);

  useEffect(() => {
    if (!query) {
      loadPatients("", patientTab === "list");
      return;
    }
    const t = setTimeout(
      () => loadPatients(query, patientTab === "list"),
      300
    );
    return () => clearTimeout(t);
    /* eslint-disable-next-line */
  }, [query, patientTab]);

  useEffect(() => {
    if (presetPatientId) {
      api
        .get(`/clinic-patients/${presetPatientId}`)
        .then((r) => setPatient(r.data))
        .catch(() => {});
    }
    if (presetType === "followup") setType("followup");
    if (presetAppointmentId) setAppointmentId(presetAppointmentId);
  }, [presetPatientId, presetAppointmentId, presetType]);

  /* إضافة مريض جديد */
  const addNewPatient = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    if (!newPatient.name.trim()) return setErr("الاسم مطلوب");
    if (!newPatient.nationalId.trim()) return setErr("الرقم القومي مطلوب");
    if (!newPatient.phone.trim()) return setErr("التليفون مطلوب");

    setSavingPatient(true);
    try {
      const fd = new FormData();
      fd.append("name", newPatient.name.trim());
      fd.append("nationalId", newPatient.nationalId.trim());
      fd.append("phone", newPatient.phone.trim());
      fd.append("address", newPatient.address.trim());
      if (idCardFile) fd.append("idCardImage", idCardFile);

      const { data } = await api.post("/clinic-patients", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setPatient(data);
      setNewPatient({ name: "", nationalId: "", phone: "", address: "" });
      setIdCardFile(null);
      setMsg(
        `تمت إضافة المريض: ${data.name}${
          data.idCardImage ? " — مع صورة البطاقة" : ""
        } ✅`
      );
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في إضافة المريض");
    } finally {
      setSavingPatient(false);
    }
  };

  const openEditPatient = (p) => {
    setEditingPatient(p);
    setEditForm({
      name: p.name || "",
      nationalId: p.nationalId || "",
      phone: p.phone || "",
      address: p.address || "",
      isActive: p.isActive !== false,
    });
    setEditFile(null);
    setErr("");
    setMsg("");
  };

  const saveEditPatient = async (e) => {
    e.preventDefault();
    if (!editingPatient) return;

    if (!editForm.name.trim()) return setErr("الاسم مطلوب");
    if (!editForm.nationalId.trim()) return setErr("الرقم القومي مطلوب");
    if (!editForm.phone.trim()) return setErr("التليفون مطلوب");

    setSavingEdit(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("name", editForm.name.trim());
      fd.append("nationalId", editForm.nationalId.trim());
      fd.append("phone", editForm.phone.trim());
      fd.append("address", editForm.address.trim());
      fd.append("isActive", String(editForm.isActive));
      if (editFile) fd.append("idCardImage", editFile);

      const { data } = await api.put(
        `/clinic-patients/${editingPatient._id}`,
        fd,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      setPatients((prev) =>
        prev.map((p) => (p._id === data._id ? data : p))
      );
      if (patient?._id === data._id) setPatient(data);

      setMsg(`✅ تم تحديث بيانات المريض: ${data.name}`);
      setEditingPatient(null);
      setEditFile(null);
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في التعديل");
    } finally {
      setSavingEdit(false);
    }
  };

  const deletePatient = async (p) => {
    if (
      !window.confirm(
        `حذف المريض "${p.name}"؟\nهيتم حذف بياناته من النظام نهائيًا.`
      )
    )
      return;

    setErr("");
    setMsg("");
    try {
      await api.delete(`/clinic-patients/${p._id}`);
      setPatients((prev) => prev.filter((x) => x._id !== p._id));
      if (patient?._id === p._id) setPatient(null);
      setMsg(`🗑️ تم حذف المريض: ${p.name}`);
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  /* تسجيل الكشف → يظهر الريسيت */
  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (!patient) return setErr("اختر المريض");
    if (!doctor) return setErr("اختر الدكتور");

    setLoading(true);
    try {
      const { data } = await api.post("/visits", {
        patient: patient._id,
        doctor,
        type,
        visitFee: Number(visitFee) || 0,
        complaint,
        appointmentId: appointmentId || undefined,
      });

      const selectedDoctor = doctors.find((d) => d._id === doctor);

      setReceipt({
        visitId: data._id,
        visitNumber: data.visitNumber,
        doctorName: selectedDoctor?.name || data.doctor?.name || "—",
        doctorSpecialty:
          selectedDoctor?.specialty || data.doctor?.specialty || "",
        patientName: patient.name || "—",
        nationalId: patient.nationalId || "—",
        phone: patient.phone || "—",
        type: type === "followup" ? "إعادة" : "كشف جديد",
        visitFee: Number(visitFee) || 0,
        complaint: complaint || "",
        date: new Date(),
      });

      setMsg(`تم تسجيل كشف #${data.visitNumber} ✅`);
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحفظ");
    } finally {
      setLoading(false);
    }
  };

  const closeReceiptAndGo = () => {
    const id = receipt?.visitId;
    setReceipt(null);
    if (id) nav(`/visits/${id}`);
  };

  const printReceipt = () => {
    window.print();
  };

  const activePatients = useMemo(
    () => patients.filter((p) => p.isActive !== false),
    [patients]
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="print:hidden">
        <Link
          to="/visits"
          className="text-sm text-brand-green-700 hover:underline"
        >
          ← رجوع للكشوف
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
          تسجيل كشف جديد
        </h1>
        {appointmentId && (
          <p className="text-sm text-brand-green-700 mt-1 font-bold">
            📌 من حجز مسبق
          </p>
        )}
      </div>

      {msg && (
        <div className="print:hidden rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">
          {msg}
        </div>
      )}
      {err && (
        <div className="print:hidden rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
          {err}
        </div>
      )}

      <form onSubmit={submit} className="space-y-6 print:hidden">
        {/* ===== المريض ===== */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-lg font-bold text-brand-green-900">المريض</h2>
            <p className="text-xs text-gray-500 mt-1">
              اختر مريض من العيادة أو أضف مريض جديد
            </p>
          </div>

          {patient ? (
            <div className="p-6">
              <div className="flex items-center justify-between bg-brand-green-50 border border-brand-green-200 rounded-lg px-4 py-3">
                <div>
                  <div className="font-bold text-brand-green-900">
                    {patient.name}
                  </div>
                  <div className="text-xs text-brand-green-700">
                    {patient.phone} — {patient.nationalId}
                  </div>
                  {patient.idCardImage && (
                    <div className="text-xs text-brand-green-700 mt-1">
                      📷 صورة البطاقة محفوظة
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPatient(null)}
                  className="text-xs font-bold text-red-600 hover:text-red-700"
                >
                  تغيير
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-gray-100">
                <div
                  className={`grid gap-2 p-1 bg-gray-100 rounded-lg ${
                    canManagePatients ? "grid-cols-3" : "grid-cols-2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPatientTab("list")}
                    className={`py-2.5 rounded-md font-bold text-sm transition ${
                      patientTab === "list"
                        ? "bg-white text-brand-green-900 shadow-sm"
                        : "text-gray-600 hover:text-brand-green-900"
                    }`}
                  >
                    🏥 مرضى العيادة
                  </button>
                  <button
                    type="button"
                    onClick={() => setPatientTab("new")}
                    className={`py-2.5 rounded-md font-bold text-sm transition ${
                      patientTab === "new"
                        ? "bg-white text-brand-green-900 shadow-sm"
                        : "text-gray-600 hover:text-brand-green-900"
                    }`}
                  >
                    ➕ مريض جديد
                  </button>
                  {canManagePatients && (
                    <button
                      type="button"
                      onClick={() => setPatientTab("manage")}
                      className={`py-2.5 rounded-md font-bold text-sm transition ${
                        patientTab === "manage"
                          ? "bg-white text-brand-green-900 shadow-sm"
                          : "text-gray-600 hover:text-brand-green-900"
                      }`}
                    >
                      👥 إدارة المرضى
                    </button>
                  )}
                </div>
              </div>

              <div className="p-6 space-y-3">
                {patientTab === "list" && (
                  <>
                    <input
                      type="text"
                      placeholder="ابحث بالاسم / التليفون / الرقم القومي"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                    />
                    <div className="max-h-72 overflow-y-auto border rounded-lg divide-y">
                      {loadingPatients ? (
                        <p className="p-4 text-center text-gray-400 text-sm">
                          جاري التحميل...
                        </p>
                      ) : activePatients.length === 0 ? (
                        <div className="p-4 text-center text-sm text-gray-500">
                          مفيش مرضى مسجلين بعد.{" "}
                          <button
                            type="button"
                            onClick={() => setPatientTab("new")}
                            className="text-brand-green-700 font-bold hover:underline"
                          >
                            أضف مريض جديد
                          </button>
                        </div>
                      ) : (
                        activePatients.map((c) => (
                          <button
                            key={c._id}
                            type="button"
                            onClick={() => setPatient(c)}
                            className="w-full text-right p-3 hover:bg-brand-green-50"
                          >
                            <div className="font-bold text-brand-green-900 text-sm">
                              {c.name}
                            </div>
                            <div className="text-xs text-gray-500">
                              {c.phone} — {c.nationalId}
                            </div>
                            {c.idCardImage && (
                              <div className="text-xs text-brand-green-700 mt-0.5">
                                📷 صورة البطاقة محفوظة
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </>
                )}

                {patientTab === "new" && (
                  <>
                    <div>
                      <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                        الاسم <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={newPatient.name}
                        onChange={(e) =>
                          setNewPatient({ ...newPatient, name: e.target.value })
                        }
                        className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                          الرقم القومي <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={newPatient.nationalId}
                          onChange={(e) =>
                            setNewPatient({
                              ...newPatient,
                              nationalId: e.target.value,
                            })
                          }
                          placeholder="14 رقم"
                          className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                          التليفون <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="tel"
                          value={newPatient.phone}
                          onChange={(e) =>
                            setNewPatient({
                              ...newPatient,
                              phone: e.target.value,
                            })
                          }
                          className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                        العنوان
                      </label>
                      <textarea
                        rows={2}
                        value={newPatient.address}
                        onChange={(e) =>
                          setNewPatient({
                            ...newPatient,
                            address: e.target.value,
                          })
                        }
                        className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 resize-none"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                        📷 صورة البطاقة (اختياري)
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        capture="environment"
                        onChange={(e) =>
                          setIdCardFile(e.target.files[0] || null)
                        }
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
                      />
                      {idCardFile && (
                        <p className="mt-1.5 text-xs text-brand-green-700">
                          ✓ {idCardFile.name} (
                          {(idCardFile.size / 1024).toFixed(1)} KB)
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={addNewPatient}
                      disabled={savingPatient}
                      className="w-full py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                    >
                      {savingPatient
                        ? "جاري الحفظ..."
                        : "💾 حفظ المريض واختياره"}
                    </button>
                  </>
                )}

                {patientTab === "manage" && canManagePatients && (
                  <>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="ابحث بالاسم / التليفون / الرقم القومي..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="flex-1 px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                      />
                      <button
                        type="button"
                        onClick={() => loadPatients(query, false)}
                        className="px-4 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800"
                      >
                        🔍
                      </button>
                    </div>

                    {loadingPatients ? (
                      <p className="p-4 text-center text-gray-400 text-sm">
                        جاري التحميل...
                      </p>
                    ) : patients.length === 0 ? (
                      <p className="p-4 text-center text-sm text-gray-500">
                        مفيش مرضى مطابقين
                      </p>
                    ) : (
                      <div className="border rounded-lg overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm min-w-[650px]">
                            <thead className="bg-brand-green-50 text-brand-green-900">
                              <tr>
                                <th className="text-right font-bold px-3 py-2">
                                  الاسم
                                </th>
                                <th className="text-right font-bold px-3 py-2">
                                  التليفون
                                </th>
                                <th className="text-right font-bold px-3 py-2">
                                  الرقم القومي
                                </th>
                                <th className="text-right font-bold px-3 py-2">
                                  الحالة
                                </th>
                                <th className="px-3 py-2"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {patients.map((p) => (
                                <tr
                                  key={p._id}
                                  className="border-t hover:bg-gray-50"
                                >
                                  <td className="px-3 py-2 font-bold text-brand-green-900">
                                    {p.name}
                                    {p.idCardImage && (
                                      <span className="ml-1 text-xs">📷</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-xs text-gray-600">
                                    {p.phone || "—"}
                                  </td>
                                  <td className="px-3 py-2 text-xs font-mono text-gray-600">
                                    {p.nationalId || "—"}
                                  </td>
                                  <td className="px-3 py-2 text-xs">
                                    {p.isActive !== false ? (
                                      <span className="px-2 py-0.5 rounded bg-green-100 text-green-800 font-bold">
                                        نشط
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded bg-gray-200 text-gray-700 font-bold">
                                        معطل
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-left whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => openEditPatient(p)}
                                      className="text-xs font-bold text-brand-green-700 hover:underline mr-3"
                                    >
                                      ✏️ تعديل
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deletePatient(p)}
                                      className="text-xs font-bold text-red-600 hover:underline"
                                    >
                                      🗑️ حذف
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* ===== بيانات الكشف ===== */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-lg font-bold text-brand-green-900">
            بيانات الكشف
          </h2>

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              الدكتور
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                نوع الكشف
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
              >
                <option value="new">كشف جديد</option>
                <option value="followup">إعادة</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                رسوم الكشف (ج)
              </label>
              <input
                type="number"
                min="0"
                value={visitFee}
                onChange={(e) => setVisitFee(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              شكوى المريض
            </label>
            <textarea
              rows={2}
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 resize-none"
            />
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
          >
            {loading ? "جاري التسجيل..." : "تسجيل الكشف"}
          </button>
          <Link
            to="/visits"
            className="flex-1 py-3 rounded-lg font-bold text-center text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
          >
            إلغاء
          </Link>
        </div>
      </form>

      {/* مودال تعديل مريض */}
      {editingPatient && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 print:hidden"
          onClick={() => setEditingPatient(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-bold text-brand-green-900">
                ✏️ تعديل بيانات المريض
              </h3>
              <button
                type="button"
                onClick={() => setEditingPatient(null)}
                className="text-gray-500 hover:text-gray-700 text-2xl leading-none"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveEditPatient} className="p-5 space-y-3">
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  الاسم <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) =>
                    setEditForm({ ...editForm, name: e.target.value })
                  }
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    الرقم القومي <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editForm.nationalId}
                    onChange={(e) =>
                      setEditForm({ ...editForm, nationalId: e.target.value })
                    }
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    التليفون <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    value={editForm.phone}
                    onChange={(e) =>
                      setEditForm({ ...editForm, phone: e.target.value })
                    }
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  العنوان
                </label>
                <textarea
                  rows={2}
                  value={editForm.address}
                  onChange={(e) =>
                    setEditForm({ ...editForm, address: e.target.value })
                  }
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 resize-none"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  📷 تغيير صورة البطاقة (اختياري)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setEditFile(e.target.files[0] || null)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm"
                />
              </div>

              <div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isActive}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        isActive: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-brand-green-700"
                  />
                  <span className="text-sm font-bold text-brand-green-900">
                    المريض نشط
                  </span>
                </label>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex-1 py-2.5 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                >
                  {savingEdit ? "جاري الحفظ..." : "💾 حفظ التعديلات"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingPatient(null)}
                  className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          🧾 مودال الريسيت (يظهر بعد التسجيل)
         ============================================================ */}
      {receipt && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 print:bg-white print:p-0">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden print:shadow-none print:rounded-none print:max-w-none">
            {/* أزرار الشاشة فقط */}
            <div className="print:hidden px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
              <h3 className="font-bold text-brand-green-900">🧾 إيصال الكشف</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={printReceipt}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-brand-green-700 hover:bg-brand-green-800"
                >
                  🖨️ طباعة
                </button>
                <button
                  type="button"
                  onClick={closeReceiptAndGo}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
                >
                  متابعة
                </button>
              </div>
            </div>

            {/* محتوى الريسيت */}
            <div id="visit-receipt" className="p-5">
              <div className="text-center mb-4">
                <img
                  src={logo}
                  alt="شعار المؤسسة"
                  className="mx-auto w-16 h-16 object-contain mb-2"
                />
                <div className="text-lg font-extrabold text-brand-green-900">
                  مؤسسة النور الخيرية
                </div>
                <div className="text-xs text-gray-500">بجصفا — العيادة</div>
                <div className="mt-2 text-sm font-extrabold text-brand-green-800 border-y-2 border-brand-green-700 py-1.5">
                  إيصال كشف طبي
                </div>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 mb-3">
                <div>
                  <b>رقم الكشف:</b> #{receipt.visitNumber}
                </div>
                <div>
                  <b>التاريخ:</b>{" "}
                  {receipt.date.toLocaleDateString("ar-EG")}
                </div>
                <div>
                  <b>الوقت:</b>{" "}
                  {receipt.date.toLocaleTimeString("ar-EG", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
                <div>
                  <b>النوع:</b> {receipt.type}
                </div>
              </div>

              <div className="border-t border-dashed border-gray-300 my-3" />

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-3 border-b border-dotted border-gray-200 pb-2">
                  <span className="font-bold text-gray-600">اسم الدكتور</span>
                  <span className="font-extrabold text-brand-green-900 text-left">
                    {receipt.doctorName}
                    {receipt.doctorSpecialty
                      ? ` (${receipt.doctorSpecialty})`
                      : ""}
                  </span>
                </div>

                <div className="flex justify-between gap-3 border-b border-dotted border-gray-200 pb-2">
                  <span className="font-bold text-gray-600">اسم المريض</span>
                  <span className="font-extrabold text-brand-green-900 text-left">
                    {receipt.patientName}
                  </span>
                </div>

                <div className="flex justify-between gap-3 border-b border-dotted border-gray-200 pb-2">
                  <span className="font-bold text-gray-600">الرقم القومي</span>
                  <span className="font-extrabold font-mono text-left tracking-wide">
                    {receipt.nationalId}
                  </span>
                </div>

                <div className="flex justify-between gap-3 border-b border-dotted border-gray-200 pb-2">
                  <span className="font-bold text-gray-600">رقم التليفون</span>
                  <span className="font-extrabold text-left">
                    {receipt.phone}
                  </span>
                </div>

                {receipt.visitFee > 0 && (
                  <div className="flex justify-between gap-3 border-b border-dotted border-gray-200 pb-2">
                    <span className="font-bold text-gray-600">رسوم الكشف</span>
                    <span className="font-extrabold text-left">
                      {Number(receipt.visitFee).toLocaleString()} ج
                    </span>
                  </div>
                )}

                {receipt.complaint && (
                  <div className="border-b border-dotted border-gray-200 pb-2">
                    <div className="font-bold text-gray-600 mb-1">الشكوى</div>
                    <div className="text-sm">{receipt.complaint}</div>
                  </div>
                )}
              </div>

              <div className="border-t border-dashed border-gray-300 my-4" />

              <div className="grid grid-cols-2 gap-6 text-center text-xs text-gray-600">
                <div>
                  <div>توقيع الطبيب</div>
                  <div className="border-b border-gray-400 h-8 mt-1" />
                </div>
                <div>
                  <div>توقيع المريض</div>
                  <div className="border-b border-gray-400 h-8 mt-1" />
                </div>
              </div>

              <div className="text-center text-[10px] text-gray-400 mt-4">
                مؤسسة النور الخيرية — بجصفا
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CSS الطباعة — يطبع الريسيت فقط لما المستخدم يضغط طباعة */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #visit-receipt, #visit-receipt * { visibility: visible; }
          #visit-receipt {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 6mm;
            background: white;
          }
          .print\\:hidden { display: none !important; }
          @page {
            size: 80mm auto;
            margin: 4mm;
          }
        }
      `}</style>
    </div>
  );
}