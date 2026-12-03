'use client';

import { FilePickButton, DateField, DropdownField, ActionButton, TextAreaField, TextField } from '@/components/aster-controls';
import { useEffect, useState } from 'react';
import { AlertCircle, ImagePlus, X, Paperclip, FileText, ExternalLink } from 'lucide-react';
import { getCategoriesCached } from '@/lib/query/queries';
import { resolveMediaUrl } from '@/lib/api/client';
import { filesApi } from '@/lib/api/files';
import type { CategoryResponse, Platform, ProductResponse, ProductCreateRequest } from '@/lib/api/types';
import { PLATFORM_LABEL, PLATFORM_OPTIONS } from '@/lib/products/meta';
import { ACCEPTED_DOCUMENT_ACCEPT, ACCEPTED_IMAGE_ACCEPT, validateUploadFile } from '@/lib/uploads/validate';
import { BudgetCombobox } from '@/components/budget-combobox';
import { parsePriceDigits, priceToDigits, validatePriceDigits } from '@/lib/currency-input';
import { AfSpinner } from '@fangxinyan/aster-ui/core';

interface ProductFormProps {
  initial?: ProductResponse | null;
  submitLabel: string;
  submitting: boolean;
  error?: string;
  disabled?: boolean;
  /** Emits a clean payload with only the fields the user set. */
  onSubmit: (payload: ProductCreateRequest) => void;
  onCancel?: () => void;
}

/** Convert an ISO date/datetime to a yyyy-MM-dd value for <input type="date">. */
function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

/** Today's date as yyyy-MM-dd (local time). */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function labelFromAttachmentUrl(url: string): string {
  const part = url.split('/').pop() ?? '';
  try {
    return decodeURIComponent(part) || 'Tệp đính kèm';
  } catch {
    return part || 'Tệp đính kèm';
  }
}

export function ProductForm({ initial, submitLabel, submitting, error, disabled = false, onSubmit, onCancel }: ProductFormProps) {
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '');
  const [attachmentUrl, setAttachmentUrl] = useState(initial?.attachmentUrl ?? '');
  const [attachmentLabel, setAttachmentLabel] = useState(
    initial?.attachmentUrl ? labelFromAttachmentUrl(initial.attachmentUrl) : '',
  );
  const [budget, setBudget] = useState(priceToDigits(initial?.budget));
  const [categoryId, setCategoryId] = useState(initial?.categoryId != null ? String(initial.categoryId) : '');
  const [platform, setPlatform] = useState<string>(initial?.requiredPlatform ?? '');
  const [minFollowers, setMinFollowers] = useState(initial?.minFollowers != null ? String(initial.minFollowers) : '');
  const [slots, setSlots] = useState(initial?.slots != null ? String(initial.slots) : '1');
  const [deadline, setDeadline] = useState(toDateInput(initial?.deadline));

  const [uploading, setUploading] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [attachmentUploadError, setAttachmentUploadError] = useState('');
  const [formError, setFormError] = useState('');

  // Per-field errors
  const [titleError, setTitleError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');
  const [budgetError, setBudgetError] = useState('');
  const [slotsError, setSlotsError] = useState('');
  const [deadlineError, setDeadlineError] = useState('');
  const [minFollowersError, setMinFollowersError] = useState('');

  useEffect(() => {
    getCategoriesCached().then(setCategories).catch(() => setCategories([]));
  }, []);

  const flatCategories: CategoryResponse[] = categories.flatMap((c) => [c, ...(c.children ?? [])]);

  // ─── Field validators ───────────────────────────────────────────

  function validateTitle(v: string): string {
    if (!v.trim()) return 'Vui lòng nhập tiêu đề.';
    if (v.trim().length < 5) return 'Tiêu đề phải có ít nhất 5 ký tự.';
    if (v.trim().length > 200) return 'Tiêu đề không được vượt quá 200 ký tự.';
    return '';
  }

  function validateDescription(v: string): string {
    if (!v.trim()) return '';
    if (v.trim().length < 20) return 'Mô tả phải có ít nhất 20 ký tự (nếu điền).';
    if (v.trim().length > 3000) return 'Mô tả không được vượt quá 3000 ký tự.';
    return '';
  }

  function validateBudget(v: string): string {
    return validatePriceDigits(v, { fieldLabel: 'Ngân sách' });
  }

  function validateSlots(v: string): string {
    const n = Number(v);
    if (!v) return 'Vui lòng nhập số suất.';
    if (isNaN(n) || !Number.isInteger(n)) return 'Số suất phải là số nguyên.';
    if (n < 1) return 'Số suất phải ít nhất là 1.';
    if (n > 1000) return 'Số suất không được vượt quá 1000.';
    return '';
  }

  function validateDeadline(v: string): string {
    if (!v) return '';
    if (v < todayISO()) return 'Hạn ứng tuyển không được là ngày trong quá khứ.';
    return '';
  }

  function validateMinFollowers(v: string): string {
    if (!v) return '';
    const n = Number(v);
    if (isNaN(n)) return 'Người theo dõi tối thiểu không phải là số hợp lệ.';
    if (n < 100) return 'Người theo dõi tối thiểu phải ít nhất là 100.';
    if (n > 100_000_000) return 'Người theo dõi tối thiểu không được vượt quá 100,000,000.';
    return '';
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationError = validateUploadFile(file, 'image');
    if (validationError) {
      setUploadError(validationError);
      e.target.value = '';
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const res = await filesApi.upload(file);
      setImageUrl(res.url);
    } catch {
      setUploadError('Tải ảnh thất bại. Thử lại hoặc dán URL ảnh.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleAttachmentFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationError = validateUploadFile(file, 'document');
    if (validationError) {
      setAttachmentUploadError(validationError);
      e.target.value = '';
      return;
    }
    setUploadingAttachment(true);
    setAttachmentUploadError('');
    try {
      const res = await filesApi.upload(file);
      setAttachmentUrl(res.url);
      setAttachmentLabel(file.name);
    } catch {
      setAttachmentUploadError('Tải tệp thất bại. Vui lòng thử lại.');
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    // Run all validators
    const tErr = validateTitle(title);
    const dErr = validateDescription(description);
    const bErr = validateBudget(budget);
    const sErr = validateSlots(slots);
    const dlErr = validateDeadline(deadline);
    const mfErr = validateMinFollowers(minFollowers);

    setTitleError(tErr);
    setDescriptionError(dErr);
    setBudgetError(bErr);
    setSlotsError(sErr);
    setDeadlineError(dlErr);
    setMinFollowersError(mfErr);

    if (tErr || dErr || bErr || sErr || dlErr || mfErr) return;

    const payload: ProductCreateRequest = {
      title: title.trim(),
      description: description.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      attachmentUrl: attachmentUrl.trim() || (initial ? '' : undefined),
      budget: budget ? parsePriceDigits(budget) ?? undefined : undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      requiredPlatform: (platform as Platform) || undefined,
      minFollowers: minFollowers ? Number(minFollowers) : undefined,
      slots: slots ? Number(slots) : undefined,
      deadline: deadline || undefined,
    };
    onSubmit(payload);
  }

  const inputClass = 'kol-field';
  const inputErrorClass = 'kol-field kol-field-error';
  const labelClass = 'block text-sm font-bold text-ink mb-1.5';

  const filled = [title.trim(), description.trim(), imageUrl, budget, categoryId, deadline].filter(Boolean).length;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <FormSection step={1} title="Thông tin chiến dịch" description="Tiêu đề rõ ràng giúp KOL hiểu ngay bạn cần gì.">
        {/* Title */}
        <div>
          <label className={labelClass}>Tiêu đề <span className="text-pin-red">*</span></label>
          <TextField
            type="text"
            value={title}
            onChange={(e) => { setTitle(e.target.value); if (titleError) setTitleError(''); }}
            onBlur={() => setTitleError(validateTitle(title))}
            maxLength={200}
            placeholder="VD: Tìm KOL review sản phẩm chăm sóc da"
            className={titleError ? inputErrorClass : inputClass}
          />
          <div className="flex items-center justify-between mt-1">
            {titleError
              ? <p className="text-xs text-pin-red">{titleError}</p>
              : <span />
            }
            <p className="text-xs text-mute ml-auto">{title.length}/200</p>
          </div>
        </div>
        {/* Description */}
        <div>
          <label className={labelClass}>Mô tả chi tiết</label>
          <TextAreaField
            value={description}
            onChange={(e) => { setDescription(e.target.value); if (descriptionError) setDescriptionError(''); }}
            onBlur={() => setDescriptionError(validateDescription(description))}
            rows={5}
            maxLength={3000}
            placeholder="Mô tả yêu cầu, nội dung giao, thông điệp thương hiệu…"
            className={`${descriptionError ? inputErrorClass : inputClass} resize-none`}
          />
          <div className="flex items-center justify-between mt-1">
            {descriptionError
              ? <p className="text-xs text-pin-red">{descriptionError}</p>
              : <span />
            }
            <p className="text-xs text-mute ml-auto">{description.length}/3000</p>
          </div>
        </div>
      </FormSection>

      <FormSection step={2} title="Hình ảnh & tài liệu" description="Ảnh bìa hiển thị trên thẻ chiến dịch; tệp đính kèm là tuỳ chọn.">
        {/* Image */}
        <div>
          <label className={labelClass}>Ảnh chiến dịch</label>
          {imageUrl ? (
            <div className="relative w-full aspect-[16/9] rounded-2xl overflow-hidden border border-hairline">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolveMediaUrl(imageUrl)} alt="Xem trước" className="w-full h-full object-cover" />
              <ActionButton
                type="button"
                onClick={() => setImageUrl('')}
                className="absolute top-2 right-2 grid place-items-center w-8 h-8 rounded-full bg-black/60 text-on-dark hover:bg-black/80"
                aria-label="Xoá ảnh"
              >
                <X className="w-4 h-4" />
              </ActionButton>
            </div>
          ) : (
            <FilePickButton
              className="group flex flex-col items-center justify-center gap-2 w-full aspect-[16/9] rounded-2xl border-2 border-dashed border-hairline bg-surface-soft cursor-pointer hover:border-pin-red hover:bg-pin-red/5 transition-colors"
              accept={ACCEPTED_IMAGE_ACCEPT} onFileChange={handleFile} disabled={uploading}
            >
              {uploading ? (
                <AfSpinner size={28} className="text-mute" />
              ) : (
                <>
                  <span className="grid size-12 place-items-center rounded-full bg-canvas text-mute shadow-sm transition-colors group-hover:text-pin-red">
                    <ImagePlus className="w-6 h-6" />
                  </span>
                  <span className="text-sm font-semibold text-ink">Nhấn để tải ảnh bìa</span>
                  <span className="text-xs text-mute">Tỷ lệ 16:9 hiển thị đẹp nhất</span>
                </>
              )}
            </FilePickButton>
          )}
          {uploadError && <p className="text-sm text-pin-red mt-1.5">{uploadError}</p>}
        </div>
        {/* Attachment — contract / terms for KOLs */}
        <div>
          <label className={labelClass}>Tệp đính kèm (hợp đồng / điều khoản)</label>
          {attachmentUrl ? (
            <div className="flex items-center gap-3 p-3 rounded-xl border border-hairline bg-surface-soft">
              <FileText className="w-5 h-5 text-mute shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink truncate">{attachmentLabel}</p>
                <a
                  href={resolveMediaUrl(attachmentUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-mute hover:text-ink mt-0.5"
                >
                  Xem trước
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <ActionButton
                type="button"
                onClick={() => {
                  setAttachmentUrl('');
                  setAttachmentLabel('');
                }}
                className="grid place-items-center w-8 h-8 rounded-full hover:bg-hairline text-mute hover:text-ink shrink-0"
                aria-label="Xoá tệp đính kèm"
              >
                <X className="w-4 h-4" />
              </ActionButton>
            </div>
          ) : (
            <FilePickButton
              className="flex items-center gap-3 w-full px-4 py-3.5 rounded-2xl border-2 border-dashed border-hairline bg-surface-soft cursor-pointer hover:border-pin-red hover:bg-pin-red/5 transition-colors text-left"
              accept={ACCEPTED_DOCUMENT_ACCEPT}
                onFileChange={handleAttachmentFile}
                disabled={uploadingAttachment}
            >
              {uploadingAttachment ? (
                <AfSpinner size={20} className="text-mute shrink-0" />
              ) : (
                <Paperclip className="w-5 h-5 text-mute shrink-0" />
              )}
              <div className="min-w-0">
                <span className="text-sm text-ink font-medium block">Tải hợp đồng hoặc điều khoản</span>
                <span className="text-xs text-mute">PDF, DOC, DOCX — tối đa 10MB (tuỳ chọn)</span>
              </div>
            </FilePickButton>
          )}
          {attachmentUploadError && <p className="text-sm text-pin-red mt-1.5">{attachmentUploadError}</p>}
        </div>
      </FormSection>

      <FormSection step={3} title="Yêu cầu KOL" description="Thu hẹp đối tượng để nhận ứng viên phù hợp hơn.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Category */}
          <div>
            <label className={labelClass}>Danh mục</label>
            <DropdownField value={categoryId} onValueChange={(value) => setCategoryId(value)} aria-label="Danh mục chiến dịch" className="max-w-full w-full">
              <option value="">Chọn danh mục</option>
              {flatCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </DropdownField>
          </div>
          {/* Platform */}
          <div>
            <label className={labelClass}>Nền tảng yêu cầu</label>
            <DropdownField value={platform} onValueChange={(value) => setPlatform(value)} aria-label="Nền tảng yêu cầu" className="max-w-full w-full">
              <option value="">Mọi nền tảng</option>
              {PLATFORM_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABEL[p]}
                </option>
              ))}
            </DropdownField>
          </div>
        </div>
        {/* Min followers */}
        <div>
          <label className={labelClass}>Người theo dõi tối thiểu</label>
          <TextField
            type="number"
            min={0}
            value={minFollowers}
            onChange={(e) => { setMinFollowers(e.target.value); if (minFollowersError) setMinFollowersError(''); }}
            onBlur={() => setMinFollowersError(validateMinFollowers(minFollowers))}
            placeholder="VD: 10000"
            className={minFollowersError ? inputErrorClass : inputClass}
          />
          {minFollowersError && <p className="text-xs text-pin-red mt-1">{minFollowersError}</p>}
        </div>
      </FormSection>

      <FormSection step={4} title="Ngân sách & thời hạn">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Budget */}
          <div>
            <label className={labelClass}>Ngân sách (VND)</label>
            <BudgetCombobox
              value={budget}
              onValueChange={(digits) => { setBudget(digits); if (budgetError) setBudgetError(''); }}
              onValidate={setBudgetError}
              validateOptions={{ fieldLabel: 'Ngân sách' }}
              hasError={!!budgetError}
            />
            <p className="text-[11px] text-mute mt-1">Chọn mức gợi ý hoặc nhập số tùy ý.</p>
            {budgetError && <p className="text-xs text-pin-red mt-1">{budgetError}</p>}
          </div>
          {/* Slots */}
          <div>
            <label className={labelClass}>Số suất tuyển</label>
            <TextField
              type="number"
              min={1}
              max={1000}
              value={slots}
              onChange={(e) => { setSlots(e.target.value); if (slotsError) setSlotsError(''); }}
              onBlur={() => setSlotsError(validateSlots(slots))}
              className={slotsError ? inputErrorClass : inputClass}
            />
            {slotsError && <p className="text-xs text-pin-red mt-1">{slotsError}</p>}
          </div>
        </div>
        {/* Deadline */}
        <div>
          <label className={labelClass}>Hạn ứng tuyển</label>
          <DateField
            aria-label="Hạn ứng tuyển"
            value={deadline}
            min={todayISO()}
            invalid={!!deadlineError}
            onValueChange={(value) => {
              setDeadline(value);
              setDeadlineError(validateDeadline(value));
            }}
          />
          {deadlineError && <p className="text-xs text-pin-red mt-1">{deadlineError}</p>}
        </div>
      </FormSection>

      {(formError || error) && (
        <p role="alert" className="flex items-start gap-2 text-sm text-pin-red font-medium bg-pin-red/10 rounded-2xl px-4 py-3">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          {formError || error}
        </p>
      )}

      <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-full bg-canvas/95 supports-[backdrop-filter]:backdrop-blur-md p-2 pl-5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.28),inset_0_0_0_1px_var(--hairline-soft)]">
        <div className="hidden sm:flex items-center gap-3 min-w-0">
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-card" aria-hidden="true">
            <div className="h-full rounded-full bg-pin-red transition-[width] duration-300" style={{ width: `${(filled / 6) * 100}%` }} />
          </div>
          <span className="text-xs font-semibold text-mute tabular-nums">{filled}/6 mục đã điền</span>
        </div>
        <div className="flex items-center gap-2 ml-auto">
          {onCancel && (
            <ActionButton
              type="button"
              onClick={onCancel}
              disabled={submitting}
              variant="ghost"
            >
              Huỷ
            </ActionButton>
          )}
          <ActionButton type="submit" disabled={disabled || submitting || uploading || uploadingAttachment} variant="accent">
            {submitting && <AfSpinner size={16} />}
            {submitLabel}
          </ActionButton>
        </div>
      </div>
    </form>
  );
}

function FormSection({ step, title, description, children }: {
  step: number;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl bg-canvas p-5 sm:p-7 shadow-[inset_0_0_0_1px_var(--hairline-soft)]">
      <header className="mb-5 flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-pin-red/10 text-sm font-bold text-pin-red tabular-nums">
          {step}
        </span>
        <div>
          <h2 className="font-display text-lg font-bold text-ink leading-8">{title}</h2>
          {description && <p className="text-sm text-mute">{description}</p>}
        </div>
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}
