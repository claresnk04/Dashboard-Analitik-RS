async function cleanupExpiredSessions(db, retentionDays = 7) {
  const days = Math.max(1, Number(retentionDays) || 7);

  // Hapus sesi revoked/expired setelah masa retensi audit terlewati.
  const [rows] = await db.execute(
    `DELETE FROM user_sessions
     WHERE (
       (revoked_at IS NOT NULL
         AND revoked_at < CURRENT_TIMESTAMP - (?::int * INTERVAL '1 day'))
       OR
       (expires_at < CURRENT_TIMESTAMP - (?::int * INTERVAL '1 day'))
     )
     RETURNING session_id`,
    [days, days]
  );
  return rows.length;
}

function startSessionCleanupJob(db) {
  const intervalMinutes = Math.max(
    1,
    Number(process.env.SESSION_CLEANUP_INTERVAL_MINUTES) || 60
  );
  const retentionDays = Math.max(
    1,
    Number(process.env.SESSION_RETENTION_DAYS) || 7
  );
  let running = false;

  const runCleanup = async () => {
    if (running) return 0;
    running = true;
    try {
      const deleted = await cleanupExpiredSessions(db, retentionDays);
      if (deleted > 0) {
        console.log(`[session-cleanup] Berhasil menghapus ${deleted} sesi lama.`);
      }
      return deleted;
    } catch (err) {
      console.error("[session-cleanup] Gagal membersihkan sesi:", err.message);
      return 0;
    } finally {
      running = false;
    }
  };

  // Jalankan berkala di background tanpa memblokir server startup / request
  const timer = setInterval(runCleanup, intervalMinutes * 60 * 1000);
  timer.unref?.(); // Agar tidak menahan proses Node.js saat shutdown

  return { stop: () => clearInterval(timer), runCleanup };
}

module.exports = {
  cleanupExpiredSessions,
  startSessionCleanupJob,
};

export {};
