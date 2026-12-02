'use client';

import { AfAutoComplete, type AfAutoCompleteOption } from '@fangxinyan/aster-ui/core';
import {
  formatPriceDigits,
  handlePriceInputChange,
  PRICE_INPUT_PLACEHOLDER,
  validatePriceDigits,
  type ValidatePriceOptions,
} from '@/lib/currency-input';
import { BUDGET_PRESETS } from '@/lib/products/budget-presets';
import { vnd } from '@/lib/products/meta';
import { cn } from '@/lib/utils';

type BudgetComboboxProps = {
  /** Digit-only value, e.g. "5000000". Empty = thỏa thuận. */
  value: string;
  onValueChange: (digits: string) => void;
  onValidate?: (error: string) => void;
  validateOptions?: ValidatePriceOptions;
  placeholder?: string;
  hasError?: boolean;
};

export function BudgetCombobox({
  value,
  onValueChange,
  onValidate,
  validateOptions,
  placeholder = PRICE_INPUT_PLACEHOLDER,
  hasError,
}: BudgetComboboxProps) {
  const options: AfAutoCompleteOption[] = BUDGET_PRESETS
    .filter((preset) => !value || !preset.value || preset.value.includes(value))
    .map((preset) => ({
      value: preset.value,
      label: preset.label,
      description: 'amount' in preset ? vnd.format(preset.amount) : preset.hint,
      group: 'Gợi ý mức ngân sách',
    }));

  if (value && !BUDGET_PRESETS.some((preset) => preset.value === value)) {
    options.push({ value, label: `Dùng ${formatPriceDigits(value)}`, description: vnd.format(Number(value)), group: 'Giá trị đang nhập' });
  }

  return (
    <AfAutoComplete
      size="lg"
      inputMode="numeric"
      aria-label="Ngân sách (VND)"
      value={formatPriceDigits(value)}
      options={options}
      filterOption={false}
      defaultActiveFirstOption={false}
      placeholder={placeholder}
      className={cn('w-full', hasError && 'text-pin-error')}
      invalid={hasError}
      emptyText="Không có gợi ý — tiếp tục nhập số tùy ý."
      onChange={(text) => onValueChange(handlePriceInputChange(text))}
      onBlur={(event) => onValidate?.(validatePriceDigits(handlePriceInputChange(event.currentTarget.value), validateOptions))}
      onSelect={(digits) => onValidate?.(validatePriceDigits(digits, validateOptions))}
    />
  );
}
