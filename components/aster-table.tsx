'use client';

import { AfTable } from '@fangxinyan/aster-ui/core';
import type { ReactNode } from 'react';

type TableRow = {
  id: string | number;
  cells: ReactNode[];
  onClick?: () => void;
};

type TableColumn = { title: ReactNode; align?: 'left' | 'right'; width?: number };

export function MarketplaceTable({ label, headers, rows }: {
  label: string;
  headers: TableColumn[];
  rows: TableRow[];
}) {
  const clickable = rows.some((row) => row.onClick);
  return <AfTable<TableRow>
    ariaLabel={label}
    data={rows}
    rowKey="id"
    size="md"
    columns={headers.map((header, index) => ({
      ...header,
      key: String(index),
      render: (_, row) => row.cells[index],
    }))}
    className="w-full min-w-0"
    tableClassName="w-full"
    onRowClick={clickable ? (row) => row.onClick?.() : undefined}
  />;
}
