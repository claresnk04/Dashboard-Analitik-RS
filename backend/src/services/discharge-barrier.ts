export function canResolveDischargeBarrier(role: string, category: string): boolean {
  if (role === 'admin_it') return true;
  if (role === 'farmasi') return category === 'PHARMACY_MEDS';
  if (role === 'kasir') return category === 'INSURANCE_AUTH';
  if (role === 'dokter') return category === 'CLINICAL_PENDING';
  if (role === 'pelayanan_igd') {
    return category !== 'PHARMACY_MEDS' && category !== 'INSURANCE_AUTH';
  }
  return false;
}
