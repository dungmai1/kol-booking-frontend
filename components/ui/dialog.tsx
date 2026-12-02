'use client';

import { AfButton, AfModal, AfSlot } from '@fangxinyan/aster-ui/core';
import { X } from 'lucide-react';
import { createContext, useContext, useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const DialogContext = createContext<{
  open: boolean;
  setOpen: (open: boolean) => void;
  titleId: string;
} | null>(null);

function useDialog() {
  const dialog = useContext(DialogContext);
  if (!dialog) throw new Error('Dialog controls must be inside Dialog');
  return dialog;
}

function Dialog({ open, defaultOpen = false, onOpenChange, children }: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const titleId = useId();
  return (
    <DialogContext.Provider value={{ open: open ?? localOpen, titleId, setOpen(next) {
      if (open === undefined) setLocalOpen(next);
      onOpenChange?.(next);
    } }}>
      {children}
    </DialogContext.Provider>
  );
}

function DialogTrigger({ asChild, children }: { asChild?: boolean; children: ReactNode }) {
  const { open, setOpen } = useDialog();
  return asChild
    ? <AfSlot aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{children}</AfSlot>
    : <AfButton aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{children}</AfButton>;
}

function DialogClose({ asChild, children }: { asChild?: boolean; children: ReactNode }) {
  const { setOpen } = useDialog();
  return asChild
    ? <AfSlot onClick={() => setOpen(false)}>{children}</AfSlot>
    : <AfButton onClick={() => setOpen(false)}>{children}</AfButton>;
}

function DialogContent({ className, children, showCloseButton = true }: {
  className?: string;
  children?: ReactNode;
  showCloseButton?: boolean;
}) {
  const { open, setOpen, titleId } = useDialog();
  return (
    <AfModal
      open={open}
      onOpenChange={setOpen}
      aria-labelledby={titleId}
      className={cn('kol-dialog w-[calc(100%_-_2rem)] max-w-lg rounded-lg border border-hairline bg-canvas p-6', className)}
      bodyClassName="relative flex min-h-0 flex-col gap-4"
      padding={0}
    >
      {children}
      {showCloseButton && (
        <AfButton
          variant="ghost"
          size="sm"
          className="kol-dialog-close absolute right-0 top-0"
          aria-label="Đóng"
          icon={<X className="size-4" aria-hidden="true" />}
          onClick={() => setOpen(false)}
        />
      )}
    </AfModal>
  );
}

function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-2 pr-8 text-left', className)} {...props} />;
}

function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />;
}

function DialogTitle({ className, ...props }: ComponentProps<'h2'>) {
  const { titleId } = useDialog();
  return <h2 className={cn('text-lg font-semibold leading-tight', className)} {...props} id={titleId} />;
}

function DialogDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm text-mute', className)} {...props} />;
}

export { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger };
