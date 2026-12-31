export type DischargeMilestoneValues = {
  doctor_visit_at?: Date | string | null;
  discharge_order_at?: Date | string | null;
};

function toTimestamp(value: Date | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : Number.NaN;
}

export function validateDischargeMilestones(
  updates: DischargeMilestoneValues,
  current: DischargeMilestoneValues = {},
  now = Date.now()
): string | null {
  const doctorVisitValue = Object.prototype.hasOwnProperty.call(updates, 'doctor_visit_at')
    ? updates.doctor_visit_at
    : current.doctor_visit_at;
  const dischargeOrderValue = Object.prototype.hasOwnProperty.call(updates, 'discharge_order_at')
    ? updates.discharge_order_at
    : current.discharge_order_at;
  const doctorVisitAt = toTimestamp(doctorVisitValue);
  const dischargeOrderAt = toTimestamp(dischargeOrderValue);

  if (Number.isNaN(doctorVisitAt)) return 'Waktu visite tidak valid.';
  if (Number.isNaN(dischargeOrderAt)) return 'Waktu instruksi pulang tidak valid.';
  if (doctorVisitAt !== null && doctorVisitAt > now) {
    return 'Waktu visite tidak boleh berada di masa depan.';
  }
  if (dischargeOrderAt !== null && dischargeOrderAt > now) {
    return 'Waktu instruksi pulang tidak boleh berada di masa depan.';
  }
  if (doctorVisitAt !== null && dischargeOrderAt !== null && dischargeOrderAt < doctorVisitAt) {
    return 'Instruksi pulang tidak boleh lebih awal dari visite.';
  }
  return null;
}
