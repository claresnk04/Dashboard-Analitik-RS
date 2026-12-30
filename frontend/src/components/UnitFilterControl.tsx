import React from 'react';
import { Button } from './Button';

type UnitOption = {
  id_poli: number;
  nama_poli: string;
  jenis_unit?: string;
};

type UnitFilterValue = 'semua' | 'igd' | 'umum' | 'penyakit_dalam' | 'anak' | 'gigi' | 'bedah';

type UnitFilterControlProps = {
  units: UnitOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

function unitName(unit: UnitOption): string {
  return String(unit.nama_poli || '').toLocaleLowerCase('id-ID');
}

export const UNIT_FILTERS = [
  { value: 'semua', label: 'Semua Unit' },
  { value: 'igd', label: 'IGD', match: (unit) => unit.jenis_unit === 'igd' || unitName(unit).includes('igd') },
  { value: 'umum', label: 'Poli Umum', match: (unit) => unitName(unit).includes('umum') },
  { value: 'penyakit_dalam', label: 'Poli Penyakit Dalam', match: (unit) => unitName(unit).includes('penyakit dalam') },
  { value: 'anak', label: 'Poli Anak', match: (unit) => unitName(unit).includes('anak') },
  { value: 'gigi', label: 'Poli Gigi', match: (unit) => unitName(unit).includes('gigi') },
  { value: 'bedah', label: 'Poli Bedah', match: (unit) => unitName(unit).includes('bedah') },
];

export function getUnitPoliIds(units: UnitOption[], filter: string): string {
  if (filter === 'semua') return 'semua';
  const definition = UNIT_FILTERS.find((unitFilter) => unitFilter.value === filter);
  if (!definition) return '';

  return units
    .filter((unit) => definition.match(unit))
    .map((unit) => Number(unit.id_poli))
    .filter((id) => Number.isInteger(id) && id > 0)
    .join(',');
}

export default function UnitFilterControl({
  units,
  value,
  onChange,
  className = '',
}: UnitFilterControlProps) {
  return (
    <div className={`unit-filter-pills ${className}`.trim()}>
      {UNIT_FILTERS.map((filter) => {
        const available = filter.value === 'semua' || getUnitPoliIds(units, filter.value) !== '';
        return (
          <Button
            key={filter.value}
            type="button"
            className={`unit-filter-pill${value === filter.value ? ' is-active' : ''}`}
            variant="outline"
            size="sm"
            isActive={value === filter.value}
            onClick={() => onChange(filter.value)}
            aria-pressed={value === filter.value}
            disabled={!available}
            title={available ? undefined : 'Unit ini belum tersedia di database.'}
          >
            {filter.label}
          </Button>
        );
      })}
    </div>
  );
}
