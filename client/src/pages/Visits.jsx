import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

const today = () => {
  const d = new Date();
  return d.toISOString().split("T")[0];
};

export default function Visits() {
  const { isAdmin } = useAuth();
  const canSeeMoney = isAdmin();

  const [data, setData] = useState({ visits: [], totals: {}, patientSummary: null });
  const [loading, setLoading] = useState(true);
  const [doctors, setDoctors] = useState([]);
  const [pharmacies, setPharmacies] = useState([]);

  /* الفلاتر */
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [doctor, setDoctor] = useState("");
  const [pharmacy, setPharmacy] = useState("");
  const [status, setStatus] = useState("all");

  /* بحث بالمريض */
  const [q, setQ] = useState("");
  const [activeSearch, setActiveSearch] = useState("");

  /* الدكتور المختار لقائمة "على الدور" (مستقل عن فلتر الجدول) */
  const [queueDoctor, setQueueDoctor] = useState("");

  /* حالة حفظ جارية (لمنع double-click) */
  const [busyId, setBusyId] = useState(null);

  /* تحميل القوائم */
  useEffect(() => {
    api.get("/doctors").then((r) => setDoctors(r.data));
    api.get("/pharmacies").then((r) => setPharmacies(r.data));
  }, []);

  /* تحميل الكشوف */
  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.append("from", from);
    if (to) p.append("to", to);
    if (doctor) p.append("doctor", doctor);
    if (pharmacy) p.append("pharmacy", pharmacy);
    if (status !== "all") p.append("status", status);
    if (activeSearch) p.append("q", activeSearch);

    api
      .get(`/visits?${p}`)
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    /* eslint-disable-next-line */
  }, [from, to, doctor, pharmacy, status, activeSearch]);

  const resetFilters = () => {
    setFrom(today());
    setTo(today());
    setDoctor("");
    setPharmacy("");
    setStatus("all");
    setQ("");
    setActiveSearch("");
  };

  /* تطبيق البحث */
  const applySearch = () => {
    setActiveSearch(q.trim());
  };

  /* مسح البحث */
  const clearSearch = () => {
    setQ("");
    setActiveSearch("");
  };

  /* فلترة سريعة على مريض من النتيجة */
  const filterByPatient = (patientName) => {
    setQ(patientName);
    setActiveSearch(patientName);
  };

  const cancelVisit = async (id) => {
    if (!window.confirm("إلغاء الحجز / الكشف؟")) return;
    try {
      await api.delete(`/visits/${id}`);
      load();
    } catch (e) {
      alert(e.response?.data?.message || "خطأ في الإلغاء");
    }
  };

  /* ✅ تبديل الحضور — يتحفظ في الداتابيز */
  const toggleAttended = async (id) => {
    const visit = (data.visits || []).find((v) => v._id === id);
    if (!visit || busyId === id) return;

    const newAttended = !visit.attended;
    setBusyId(id);

    /* تحديث متفائل */
    setData((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v._id === id
          ? {
              ...v,
              attended: newAttended,
              // لو اتعلم حضور → نشيل الغياب محليًا لحد ما السيرفر يرد
              absent: newAttended ? false : v.absent,
            }
          : v
      ),
    }));

    try {
      await api.put(`/visits/${id}/attendance`, { attended: newAttended });
    } catch (e) {
      alert(e.response?.data?.message || "خطأ في حفظ الحضور");
      load(); // إعادة تحميل لتصحيح الحالة
    } finally {
      setBusyId(null);
    }
  };

  /* ❌ تسجيل غياب */
  const markAbsent = async (id) => {
    if (busyId === id) return;
    setBusyId(id);

    setData((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v._id === id ? { ...v, absent: true, attended: false } : v
      ),
    }));

    try {
      await api.put(`/visits/${id}/absence`, { absent: true });
    } catch (e) {
      alert(e.response?.data?.message || "خطأ في تسجيل الغياب");
      load();
    } finally {
      setBusyId(null);
    }
  };

  /* ↺ ترجيع الغائب للدور */
  const restoreAbsent = async (id) => {
    if (busyId === id) return;
    setBusyId(id);

    setData((prev) => ({
      ...prev,
      visits: prev.visits.map((v) =>
        v._id === id ? { ...v, absent: false } : v
      ),
    }));

    try {
      await api.put(`/visits/${id}/absence`, { absent: false });
    } catch (e) {
      alert(e.response?.data?.message || "خطأ في إلغاء الغياب");
      load();
    } finally {
      setBusyId(null);
    }
  };

  const visits = data.visits || [];
  const totals = data.totals || {};
  const patientSummary = data.patientSummary || null;

  /* قائمة "على الدور" — محجوزين، مش حضور، مش غياب + فلترة على الدكتور المختار */
  const onDutyQueue = useMemo(() => {
    return visits
      .filter((v) => {
        if (v.visitStatus !== "scheduled") return false;
        if (v.attended) return false;
        if (v.absent) return false;

        if (queueDoctor) {
          const vDoctorId = v.doctor?._id
            ? String(v.doctor._id)
            : String(v.doctor);
          if (vDoctorId !== String(queueDoctor)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [visits, queueDoctor]);

  /* قائمة الغائبين */
  const absentList = useMemo(() => {
    return visits.filter((v) => {
      if (v.visitStatus !== "scheduled") return false;
      if (!v.absent) return false;

      if (queueDoctor) {
        const vDoctorId = v.doctor?._id
          ? String(v.doctor._id)
          : String(v.doctor);
        if (vDoctorId !== String(queueDoctor)) return false;
      }
      return true;
    });
  }, [visits, queueDoctor]);

  /* المريض اللي عليه الدور حاليًا */
  const currentPatient = onDutyQueue[0] || null;

  /* اسم الدكتور المختار (للعرض) */
  const selectedQueueDoctorName = useMemo(() => {
    if (!queueDoctor) return null;
    const d = doctors.find((x) => String(x._id) === String(queueDoctor));
    return d?.name || null;
  }, [queueDoctor, doctors]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            to={canSeeMoney ? "/" : "/visits"}
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← {canSeeMoney ? "رجوع للداش بورد" : "رجوع"}
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            الكشوف الطبية
          </h1>
        </div>
        <Link
          to="/visits/new"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
        >
          + كشف جديد
        </Link>
      </div>

      {/* قائمة "على الدور" */}
      <div className="bg-white rounded-2xl border-2 border-brand-green-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-base font-extrabold text-brand-green-900">
            ⏭️ قائمة اللي عليهم الدور
          </h2>
          <span className="text-xs font-bold px-2 py-1 rounded bg-brand-green-50 text-brand-green-800">
            {onDutyQueue.length} في الانتظار
          </span>
        </div>

        {/* اختيار الدكتور لقائمة الدور */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <label className="text-xs font-bold text-brand-green-900 shrink-0">
            👨‍⚕️ الدكتور:
          </label>
          <select
            value={queueDoctor}
            onChange={(e) => setQueueDoctor(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg border-2 border-brand-green-200 bg-brand-green-50 font-bold text-brand-green-900"
          >
            <option value="">كل الدكاترة (الكل مع بعض)</option>
            {doctors.map((d) => (
              <option key={d._id} value={d._id}>{d.name}</option>
            ))}
          </select>
          {queueDoctor && (
            <button
              onClick={() => setQueueDoctor("")}
              className="px-3 py-2 rounded-lg text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
            >
              عرض الكل
            </button>
          )}
        </div>

        <p className="text-xs text-gray-500">
          {selectedQueueDoctorName
            ? `عرض الدور الخاص بـ: ${selectedQueueDoctorName}`
            : "عرض الدور لكل الدكاترة معًا (الترتيب حسب وقت الحجز)"}
        </p>

        {/* المريض الحالي (اللي عليه الدور) */}
        {currentPatient ? (
          <div className="p-4 rounded-xl bg-brand-yellow-100 border-2 border-brand-yellow-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-brand-green-900 opacity-70 mb-1">
                🔔 المريض اللي عليه الدور الآن
              </p>
              <p className="text-lg font-extrabold text-brand-green-900 truncate">
                {currentPatient.patient?.name || "—"}
              </p>
              <p className="text-xs text-gray-700 mt-0.5">
                {currentPatient.patient?.phone || "—"} —{" "}
                {currentPatient.patient?.nationalId || "—"}
              </p>
              <p className="text-xs text-gray-700 mt-1">
                👨‍⚕️ {currentPatient.doctor?.name || "—"} —{" "}
                <span className="font-mono">#{currentPatient.visitNumber}</span>
              </p>
            </div>
            <div className="flex gap-2 flex-wrap shrink-0">
              <button
                onClick={() => toggleAttended(currentPatient._id)}
                disabled={busyId === currentPatient._id}
                className="px-4 py-2 rounded-lg font-bold text-sm bg-brand-green-700 text-white hover:bg-brand-green-800 disabled:opacity-60"
              >
                ✅ تم الكشف / حاضر
              </button>
              <button
                onClick={() => markAbsent(currentPatient._id)}
                disabled={busyId === currentPatient._id}
                className="px-4 py-2 rounded-lg font-bold text-sm bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-60"
              >
                ❌ مش موجود
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-gray-50 border border-dashed border-gray-300 text-center text-sm text-gray-500">
            {selectedQueueDoctorName
              ? `مفيش حد في الدور حاليًا للدكتور ${selectedQueueDoctorName} 🎉`
              : "مفيش حد في الدور حاليًا 🎉"}
          </div>
        )}

        {/* القائمة الكاملة للدور */}
        {onDutyQueue.length > 1 && (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-gray-50 text-xs font-bold text-gray-700">
              قائمة الانتظار ({onDutyQueue.length - 1} بعد اللي عليه الدور)
            </div>
            <div className="divide-y max-h-64 overflow-y-auto">
              {onDutyQueue.slice(1).map((v, idx) => (
                <div
                  key={v._id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-gray-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-brand-green-100 text-brand-green-900 text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 2}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-brand-green-900 truncate">
                        {v.patient?.name || "—"}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        👨‍⚕️ {v.doctor?.name || "—"} —{" "}
                        <span className="font-mono">#{v.visitNumber}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => toggleAttended(v._id)}
                      disabled={busyId === v._id}
                      className="text-xs font-bold text-brand-green-700 hover:underline disabled:opacity-50"
                    >
                      ✅ حاضر
                    </button>
                    <button
                      onClick={() => markAbsent(v._id)}
                      disabled={busyId === v._id}
                      className="text-xs font-bold text-red-600 hover:underline disabled:opacity-50"
                    >
                      ❌ مش موجود
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* قائمة الغائبين */}
        {absentList.length > 0 && (
          <div className="border border-red-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-red-50 text-xs font-bold text-red-700">
              ❌ مش موجودين ({absentList.length}) — اضغط لترجيعهم للدور
            </div>
            <div className="divide-y max-h-40 overflow-y-auto">
              {absentList.map((v) => (
                <div
                  key={v._id}
                  className="flex items-center justify-between gap-2 px-4 py-2"
                >
                  <p className="text-sm text-gray-700 truncate">
                    {v.patient?.name || "—"}{" "}
                    <span className="text-xs text-gray-400 font-mono">
                      #{v.visitNumber}
                    </span>
                    <span className="text-xs text-gray-500 mr-2">
                      — {v.doctor?.name || "—"}
                    </span>
                  </p>
                  <button
                    onClick={() => restoreAbsent(v._id)}
                    disabled={busyId === v._id}
                    className="text-xs font-bold text-brand-green-700 hover:underline shrink-0 disabled:opacity-50"
                  >
                    ↺ رجّعه للدور
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* بحث بالمريض */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <h2 className="text-sm font-bold text-brand-green-900">
          🔍 بحث بالمريض
        </h2>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder="ابحث بالاسم أو التليفون أو رقم البطاقة"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applySearch();
              }
            }}
            className="flex-1 px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
          />
          <button
            onClick={applySearch}
            className="px-5 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800"
          >
            بحث
          </button>
          {activeSearch && (
            <button
              onClick={clearSearch}
              className="px-4 py-2.5 rounded-lg font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
            >
              مسح
            </button>
          )}
        </div>

        {activeSearch && patientSummary && patientSummary.length > 0 && (
          <div className="border border-brand-green-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-brand-green-50 text-xs font-bold text-brand-green-900 flex items-center justify-between">
              <span>
                {patientSummary.length} مريض مطابق — {totals.count} كشف
              </span>
              <span className="text-gray-600">"{activeSearch}"</span>
            </div>
            <div className="divide-y">
              {patientSummary.map((s) => (
                <div
                  key={s.patient._id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-gray-50"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-brand-green-900 text-sm">
                      {s.patient.name}
                    </div>
                    <div className="text-xs text-gray-500">
                      {s.patient.phone} — {s.patient.nationalId}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-1 rounded bg-brand-green-50 text-brand-green-900 text-xs font-bold">
                      {s.visitsCount} كشف
                    </span>
                    <button
                      onClick={() => filterByPatient(s.patient.name)}
                      className="text-xs font-bold text-brand-green-700 hover:underline"
                    >
                      عرض فقط →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeSearch && patientSummary && patientSummary.length === 0 && (
          <p className="text-sm text-gray-500 py-2">
            لا توجد كشوف مطابقة لـ "{activeSearch}"
          </p>
        )}
      </div>

      {/* فلاتر */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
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
              الدكتور
            </label>
            <select
              value={doctor}
              onChange={(e) => setDoctor(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">كل الدكاترة</option>
              {doctors.map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              الصيدلية
            </label>
            <select
              value={pharmacy}
              onChange={(e) => setPharmacy(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">كل الصيدليات</option>
              {pharmacies.map((p) => (
                <option key={p._id} value={p._id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1">
              الحالة
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="all">الكل</option>
              <option value="pending">⏳ معلقة</option>
              <option value="dispensed">✅ مصروفة</option>
            </select>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          <QuickRange label="اليوم" from={today()} to={today()} setFrom={setFrom} setTo={setTo} />
          <QuickRange label="آخر 7 أيام" from={daysAgo(7)} to={today()} setFrom={setFrom} setTo={setTo} />
          <QuickRange label="آخر 30 يوم" from={daysAgo(30)} to={today()} setFrom={setFrom} setTo={setTo} />
          <button
            onClick={resetFilters}
            className="px-4 py-2 rounded-lg text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200"
          >
            مسح الفلاتر
          </button>
        </div>
      </div>

      {/* إحصائيات — تظهر للأدمن فقط */}
      {!loading && canSeeMoney && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <Stat label="عدد الكشوف" value={totals.count || 0} />
          <Stat label="محجوزة" value={totals.scheduledCount || 0} accent="blue" />
          <Stat label="مصروفة" value={totals.dispensedCount || 0} accent="green" />
          <Stat label="معلقة" value={totals.pendingCount || 0} accent="yellow" />
          <Stat label="إجمالي الرسوم" value={`${(totals.totalFees || 0).toLocaleString()} ج`} />
          <Stat label="إجمالي الصرف" value={`${(totals.totalCost || 0).toLocaleString()} ج`} accent="green" />
        </div>
      )}

      {/* إحصائيات — للموظف (بدون مبالغ) */}
      {!loading && !canSeeMoney && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="عدد الكشوف" value={totals.count || 0} />
          <Stat label="محجوزة" value={totals.scheduledCount || 0} accent="blue" />
          <Stat label="مصروفة" value={totals.dispensedCount || 0} accent="green" />
          <Stat label="معلقة" value={totals.pendingCount || 0} accent="yellow" />
        </div>
      )}

      {/* الجدول */}
      {loading ? (
        <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : visits.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center text-gray-500">
          لا توجد كشوف في هذه الفترة
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[800px]">
              <thead className="bg-brand-green-50 text-brand-green-900">
                <tr>
                  <th className="px-2 py-3 w-10"></th>
                  <th className="text-right font-bold px-4 py-3">
                    رقم (للدكتور)
                  </th>
                  <th className="text-right font-bold px-4 py-3">التاريخ</th>
                  <th className="text-right font-bold px-4 py-3">المريض</th>
                  <th className="text-right font-bold px-4 py-3">الدكتور</th>
                  {canSeeMoney && (
                    <th className="text-right font-bold px-4 py-3">الرسوم</th>
                  )}
                  <th className="text-right font-bold px-4 py-3">الروشتة</th>
                  {canSeeMoney && (
                    <th className="text-right font-bold px-4 py-3">الصيدلية</th>
                  )}
                  <th className="text-right font-bold px-4 py-3">الحالة</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {visits.map((v) => {
                  const attended = !!v.attended;
                  const absent = !!v.absent;
                  const isScheduled = v.visitStatus === "scheduled";

                  return (
                    <tr
                      key={v._id}
                      className={`border-t ${
                        attended
                          ? "bg-brand-green-50/50"
                          : absent
                          ? "bg-red-50/50"
                          : "hover:bg-gray-50"
                      }`}
                    >
                      {/* تشيك بوكس الحضور */}
                      <td className="px-2 py-3 text-center">
                        {isScheduled && (
                          <input
                            type="checkbox"
                            checked={attended}
                            onChange={() => toggleAttended(v._id)}
                            disabled={busyId === v._id}
                            className="w-4 h-4 accent-brand-green-700 cursor-pointer disabled:opacity-50"
                            title="علم على الحضور"
                          />
                        )}
                      </td>

                      <td className="px-4 py-3 font-mono font-bold text-brand-green-900">
                        <Link
                          to={`/visits/${v._id}`}
                          className="hover:underline"
                          title={`كشف #${v.visitNumber} — د. ${
                            v.doctor?.name || "غير محدد"
                          }`}
                        >
                          #{v.visitNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {new Date(v.date).toLocaleDateString("ar-EG")}
                      </td>
                      <td className="px-4 py-3">
                        {v.patient?._id ? (
                          <button
                            onClick={() => filterByPatient(v.patient.name)}
                            className="hover:underline font-bold text-brand-green-900 text-right"
                            title="عرض كل كشوف هذا المريض"
                          >
                            {v.patient.name}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3">{v.doctor?.name || "—"}</td>
                      {canSeeMoney && (
                        <td className="px-4 py-3 font-bold">
                          {Number(v.visitFee || 0).toLocaleString()} ج
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <PrescriptionStatus visit={v} showMoney={canSeeMoney} />
                      </td>
                      {canSeeMoney && (
                        <td className="px-4 py-3">
                          {v.prescriptionPharmacy?.name ? (
                            <span className="text-xs font-bold text-brand-green-800">
                              🏥 {v.prescriptionPharmacy.name}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <VisitStatusBadge visit={v} />
                      </td>
                      <td className="px-4 py-3 text-left">
                        {isScheduled && (
                          <div className="flex flex-col gap-1 items-end">
                            {!absent ? (
                              <button
                                onClick={() => markAbsent(v._id)}
                                disabled={busyId === v._id}
                                className="text-xs font-bold text-red-600 hover:text-red-700 hover:underline disabled:opacity-50"
                              >
                                مش موجود
                              </button>
                            ) : (
                              <button
                                onClick={() => restoreAbsent(v._id)}
                                disabled={busyId === v._id}
                                className="text-xs font-bold text-brand-green-700 hover:underline disabled:opacity-50"
                              >
                                ↺ رجّعه
                              </button>
                            )}
                            <button
                              onClick={() => cancelVisit(v._id)}
                              className="text-xs font-bold text-gray-500 hover:text-red-600 hover:underline"
                            >
                              إلغاء
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* helpers */
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().split("T")[0];
}

function QuickRange({ label, from, to, setFrom, setTo }) {
  return (
    <button
      onClick={() => {
        setFrom(from);
        setTo(to);
      }}
      className="px-3 py-1.5 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
    >
      {label}
    </button>
  );
}

function Stat({ label, value, accent = "gray" }) {
  const styles = {
    gray: "bg-white border-gray-100",
    green: "bg-brand-green-50 border-brand-green-200 text-brand-green-900",
    yellow: "bg-brand-yellow-100 border-brand-yellow-300 text-brand-green-900",
    blue: "bg-blue-50 border-blue-200 text-blue-900",
  };
  return (
    <div className={`rounded-xl border p-4 ${styles[accent]}`}>
      <p className="text-xs opacity-70">{label}</p>
      <p className="mt-1 text-lg font-extrabold">{value}</p>
    </div>
  );
}

/* ============================================================
   ✅ PrescriptionStatus — بعد الإصلاح
   - بيعتمد على prescriptionStatus الأول (مش على وجود أدوية)
   - الكشف المصروف بيظهر "✅ مصروفة + المبلغ" حتى لو مفيش أدوية
   ============================================================ */
function PrescriptionStatus({ visit, showMoney }) {
  const isDispensed = visit.prescriptionStatus === "dispensed";
  const hasDrugs = visit.prescription?.length > 0;
  const hasImages = visit.prescriptionImages?.length > 0;

  /* 1) مصروفة → اعرض المبلغ */
  if (isDispensed) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="px-2 py-0.5 rounded text-xs font-bold bg-brand-green-100 text-brand-green-800 w-fit">
          ✅ مصروفة
        </span>
        {showMoney && Number(visit.prescriptionCost) > 0 && (
          <span className="text-xs text-gray-600">
            {Number(visit.prescriptionCost).toLocaleString()} ج
          </span>
        )}
        {hasImages && (
          <span className="text-[10px] text-gray-500">
            📷 {visit.prescriptionImages.length}
          </span>
        )}
      </div>
    );
  }

  /* 2) معلقة — فيها أدوية أو صور */
  if (hasDrugs || hasImages) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="px-2 py-0.5 rounded text-xs font-bold bg-brand-yellow-100 text-brand-green-900 w-fit inline-block">
          ⏳ معلقة
        </span>
        {hasImages && (
          <span className="text-[10px] text-gray-500">
            📷 {visit.prescriptionImages.length}
          </span>
        )}
      </div>
    );
  }

  /* 3) مش مصروفة ومفيش أدوية ولا صور */
  return <span className="text-xs text-gray-400">—</span>;
}

function VisitStatusBadge({ visit }) {
  if (visit.visitStatus === "scheduled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-blue-700 w-fit">
        📅 محجوز
      </span>
    );
  }
  if (
    visit.visitStatus === "completed" ||
    visit.prescriptionStatus === "dispensed"
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-brand-green-100 text-brand-green-800 w-fit">
        ✅ مكتمل
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-brand-yellow-100 text-brand-green-900 w-fit">
      🔄 جاري
    </span>
  );
}