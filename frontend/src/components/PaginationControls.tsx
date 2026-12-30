import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

type PaginationControlsProps = {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
};

export default function PaginationControls({
  page,
  pageCount,
  pageSize,
  total,
  onPageChange,
}: PaginationControlsProps) {
  if (pageCount <= 1) return null;

  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  return (
    <nav className="pagination-controls" aria-label="Navigasi halaman data">
      <span className="pagination-summary">
        Menampilkan {firstItem}–{lastItem} dari {total}
      </span>
      <div className="pagination-buttons">
        <Button
          type="button"
          className="btn-outline pagination-button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft size={14} />
          <span>Sebelumnya</span>
        </Button>
        <span className="pagination-page" aria-current="page">
          Halaman {page} dari {pageCount}
        </span>
        <Button
          type="button"
          className="btn-outline pagination-button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pageCount}
          aria-label="Halaman berikutnya"
        >
          <span>Berikutnya</span>
          <ChevronRight size={14} />
        </Button>
      </div>
    </nav>
  );
}
