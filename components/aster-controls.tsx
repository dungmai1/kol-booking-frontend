'use client';

import { AfButton, AfDatePicker, AfInput, AfSelect, AfTextarea } from '@fangxinyan/aster-ui/core';
import { Children, isValidElement, useRef, type ChangeEventHandler, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type ActionVariant = 'accent' | 'primary' | 'secondary' | 'ghost' | 'subtle' | 'outline' | 'link' | 'danger' | 'destructive';

type ActionButtonProps = ComponentProps<'button'> & {
  /** Render the full Aster button skin; omit to keep the caller's own layout classes. */
  variant?: ActionVariant;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  loading?: boolean;
  block?: boolean;
};

/**
 * Aster button. With `variant` it renders the themed Aster skin (accent = brand red);
 * without it the Aster press/focus behaviour wraps the caller's bespoke layout.
 */
export function ActionButton({ className, type = 'submit', variant, size = 'lg', loading, block, ...props }: ActionButtonProps) {
  if (variant) {
    return <AfButton
      {...props}
      type={type}
      variant={variant}
      size={size}
      loading={loading}
      block={block}
      className={cn('kol-action', className)}
    />;
  }
  return <AfButton {...props} type={type} variant="ghost" iconOnly={false} className={cn('kol-native-button', className)} />;
}

export function FilePickButton({ accept, onFileChange, inputId, disabled, ...props }: {
  accept?: string;
  onFileChange: ChangeEventHandler<HTMLInputElement>;
  inputId?: string;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input id={inputId} ref={input} type="file" accept={accept} hidden disabled={disabled} onChange={onFileChange} />
      <ActionButton {...props} type="button" disabled={disabled} onClick={() => input.current?.click()} />
    </>
  );
}

/** Preserve native field events, refs and constraints for existing controlled forms. */
export function TextField({ className, ...props }: Omit<ComponentProps<'input'>, 'size' | 'prefix' | 'style'>) {
  return <AfInput {...props} className="kol-native-field" inputClassName={className} />;
}

export function TextAreaField({ className, ...props }: Omit<ComponentProps<'textarea'>, 'style'>) {
  return <AfTextarea {...props} className="kol-native-field" inputClassName={className} resizeHandle="none" />;
}

function localDate(value: string) {
  return value ? new Date(`${value}T00:00:00`) : undefined;
}

export function DateField({ value, min = '', onValueChange, ...props }: {
  value: string;
  min?: string;
  onValueChange: (value: string) => void;
  id?: string;
  required?: boolean;
  invalid?: boolean;
  'aria-label': string;
}) {
  return <AfDatePicker
    {...props}
    className="w-full"
    value={localDate(value) ?? null}
    min={localDate(min)}
    placeholder="Chọn ngày"
    formatDisplay={(date) => date.toLocaleDateString('vi-VN')}
    onChange={(date) => onValueChange(date ? [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-') : '')}
  />;
}

/** Bridge the old JSX option lists without dispatching synthetic DOM events. */
export function DropdownField({ children, value, onValueChange, name, ...props }: {
  children: ReactNode;
  value: string | number;
  onValueChange: (value: string) => void;
  className?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  const entries = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<ComponentProps<'option'>>(child) || child.type !== 'option') return [];
    const label = Children.toArray(child.props.children).join('');
    return [{ value: String(child.props.value ?? label), label, disabled: child.props.disabled }];
  });
  const empty = entries.find((entry) => entry.value === '');
  // Aster interprets an empty key as no selected option; map it to a nonempty key.
  const options = entries.map((entry) => ({ ...entry, value: `option:${entry.value}` }));
  const current = options.find((entry) => entry.value === `option:${value}`)?.value;

  return (
    <>
      <AfSelect
        {...props}
        size="lg"
        placeholder={empty?.label ?? 'Chọn một mục'}
        options={options}
        value={current ?? ''}
        onValueChange={(next) => onValueChange(next.slice('option:'.length))}
      />
      {name && <input type="hidden" name={name} value={current ? value : ''} disabled={props.disabled} />}
    </>
  );
}
