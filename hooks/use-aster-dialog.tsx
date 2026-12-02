'use client';

import { afModal, AfTextarea, type AfModalHandle, type AfModalStaticOptions } from '@fangxinyan/aster-ui/core';
import { useEffect, useRef } from 'react';

export function useAsterDialog() {
  const pending = useRef<AfModalHandle | null>(null);
  useEffect(() => () => pending.current?.close(), []);

  async function open(options: AfModalStaticOptions) {
    if (pending.current) return false;
    const handle = afModal.confirm({ okText: 'Xác nhận', cancelText: 'Quay lại', tone: 'accent', ...options });
    pending.current = handle;
    try {
      return await handle;
    } finally {
      if (pending.current === handle) pending.current = null;
    }
  }

  return {
    confirm: (title: string) => open({ title }),
    askReason: async (title: string) => {
      let reason = '';
      const confirmed = await open({
        title,
        okText: 'Tiếp tục',
        content: <AfTextarea autoFocus aria-label={title} placeholder="Nhập lý do nếu có" rows={3}
          onValueChange={(value) => { reason = value; }} />,
      });
      return confirmed ? reason : null;
    },
  };
}
