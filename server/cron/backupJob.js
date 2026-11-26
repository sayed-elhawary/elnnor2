import cron from "node-cron";
import { createBackup, listBackups, deleteBackup } from "../helpers/backup.js";
import AuditLog from "../models/AuditLog.js";

const MAX_BACKUPS = 30; // احتفظ بآخر 30 نسخة

/* ============ توقيت مصر ============ */
function cairoTimestamp() {
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

/**
 * تشغيل المهمة: نسخة احتياطية + حذف النسخ القديمة
 */
async function runBackup() {
  console.log(`⏰ [${cairoTimestamp()}] بدء النسخ الاحتياطي التلقائي...`);
  const startTime = Date.now();

  try {
    /* 1) إنشاء النسخة */
    const backup = await createBackup();
    console.log(
      `✅ [${cairoTimestamp()}] تم إنشاء نسخة: ${backup.filename} (${backup.sizeMB} MB)`
    );

    /* 2) سجل في Audit Log */
    try {
      await AuditLog.create({
        username: "نظام تلقائي",
        userRole: "system",
        action: "create",
        entity: "User",
        entityName: `نسخة تلقائية: ${backup.filename}`,
        after: {
          filename: backup.filename,
          sizeMB: backup.sizeMB,
          size: backup.size,
          created_at: cairoTimestamp(),
        },
        source: "system",
      });
    } catch (logErr) {
      console.error("⚠️ فشل تسجيل الحركة في Audit Log:", logErr.message);
    }

    /* 3) حذف النسخ القديمة */
    const backups = listBackups();
    let deletedCount = 0;

    if (backups.length > MAX_BACKUPS) {
      const toDelete = backups.slice(MAX_BACKUPS);
      for (const b of toDelete) {
        try {
          deleteBackup(b.filename);
          deletedCount++;
          console.log(`🗑️ حذف نسخة قديمة: ${b.filename}`);
        } catch (e) {
          console.error(`⚠️ خطأ في حذف ${b.filename}:`, e.message);
        }
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(
      `🎉 [${cairoTimestamp()}] اكتمل النسخ الاحتياطي في ${duration}s — نسخ محذوفة: ${deletedCount}`
    );
  } catch (e) {
    console.error(`❌ [${cairoTimestamp()}] فشل النسخ التلقائي:`, e.message);

    /* سجل الفشل في Audit Log */
    try {
      await AuditLog.create({
        username: "نظام تلقائي",
        userRole: "system",
        action: "create",
        entity: "User",
        entityName: `❌ فشل نسخة تلقائية`,
        after: {
          error: e.message,
          failed_at: cairoTimestamp(),
        },
        source: "system",
      });
    } catch (logErr) {
      console.error("⚠️ فشل تسجيل الفشل:", logErr.message);
    }
  }
}

/**
 * بدء جدولة النسخ التلقائي
 * — بيشتغل يوميًا الساعة 2:00 صباحًا بتوقيت القاهرة
 */
export function startBackupCron() {
  /* كل يوم الساعة 2:00 صباحًا بتوقيت القاهرة */
  cron.schedule("0 2 * * *", runBackup, {
    timezone: "Africa/Cairo",
  });

  console.log(
    `⏰ [${cairoTimestamp()}] جدولة النسخ الاحتياطي التلقائي: يوميًا 2:00 صباحًا (القاهرة)`
  );

  /* (اختياري) نسخة اختبارية عند التشغيل */
  if (process.env.TEST_CRON_ON_START === "true") {
    console.log("🧪 تشغيل نسخة تجريبية عند بدء التشغيل...");
    setTimeout(() => runBackup(), 5000); // بعد 5 ثوان
  }
}

/* تصدير إضافي للاستخدام اليدوي */
export { runBackup };