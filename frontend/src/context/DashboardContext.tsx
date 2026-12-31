import React, { createContext, useContext, useEffect, useState } from 'react';
import apiClient from '../api/client';
import { useAuth } from './AuthContext';

type DashboardPeriod = 'harian' | 'bulanan' | 'tahunan';
type UnitOption = {
  id_poli: number;
  nama_poli: string;
  jenis_unit?: string;
};

type DashboardContextValue = {
  period: DashboardPeriod;
  setPeriod: React.Dispatch<React.SetStateAction<DashboardPeriod>>;
  unitFilter: string;
  setUnitFilter: React.Dispatch<React.SetStateAction<string>>;
  filterOpen: boolean;
  setFilterOpen: React.Dispatch<React.SetStateAction<boolean>>;
  units: UnitOption[];
  unitsLoading: boolean;
  unitsError: string;
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export const DASHBOARD_PERIODS = [
  { value: 'harian', label: 'Hari Ini' },
  { value: 'bulanan', label: 'Bulan Ini' },
  { value: 'tahunan', label: '1 Tahun' },
] as const;

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const [period, setPeriod] = useState<DashboardPeriod>('harian');
  const [unitFilter, setUnitFilter] = useState('semua');
  const [filterOpen, setFilterOpen] = useState(false);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [unitsError, setUnitsError] = useState('');

  useEffect(() => {
    if (!isAuthenticated || !['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it'].includes(user?.role)) {
      setUnits([]);
      setUnitsError('');
      setUnitsLoading(false);
      return undefined;
    }

    let active = true;
    setUnitsLoading(true);
    setUnitsError('');
    apiClient.get('/pelayanan/units')
      .then(({ data }) => {
        if (active) setUnits(Array.isArray(data?.items) ? data.items : []);
      })
      .catch((err) => {
        if (!active || err.response?.status === 401) return;
        setUnitsError(
          !err.response
            ? 'Gagal terhubung ke server, coba lagi.'
            : err.response.data?.message || 'Gagal memuat daftar unit.'
        );
      })
      .finally(() => {
        if (active) setUnitsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.role]);

  return (
    <DashboardContext.Provider
      value={{
        period,
        setPeriod,
        unitFilter,
        setUnitFilter,
        filterOpen,
        setFilterOpen,
        units,
        unitsLoading,
        unitsError,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error('useDashboard harus digunakan di dalam <DashboardProvider>.');
  }
  return context;
}
