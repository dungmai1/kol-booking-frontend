import { ApiError } from '@/lib/api/client';

/**
 * Vietnamese text for the backend `errorCode`s the auth screens can receive
 * (backend `common/exception/ErrorCode.java`). The backend `message` is English and is never shown.
 */
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  EMAIL_ALREADY_EXISTS: 'Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.',
  EMAIL_NOT_VERIFIED: 'Email chưa được xác nhận. Vui lòng kiểm tra hộp thư.',
  ACCOUNT_BANNED: 'Tài khoản của bạn đã bị cấm. Vui lòng liên hệ hỗ trợ.',
  ACCOUNT_INACTIVE: 'Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ hỗ trợ.',
  TOKEN_INVALID: 'Liên kết không hợp lệ. Vui lòng yêu cầu gửi lại email.',
  TOKEN_EXPIRED: 'Liên kết đã hết hạn. Vui lòng yêu cầu gửi lại email.',
  TOKEN_USED: 'Liên kết này đã được sử dụng. Vui lòng yêu cầu gửi lại email nếu cần.',
  VALIDATION_FAILED: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  RESOURCE_NOT_FOUND: 'Không tìm thấy tài khoản với email này.',
  RATE_LIMITED: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  INTERNAL_ERROR: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
};

export const GENERIC_AUTH_ERROR = 'Đã xảy ra lỗi. Vui lòng thử lại.';

/**
 * Message to show for an error thrown by an auth request.
 *
 * - HTTP errors: mapped from `errorCode`; an unknown or missing code gets `fallback`.
 * - Network / aborted / malformed errors: the client already words these in Vietnamese.
 */
export function authErrorMessage(error: unknown, fallback: string = GENERIC_AUTH_ERROR): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.kind !== 'http') return error.message || fallback;
  if (error.status === 429) return AUTH_ERROR_MESSAGES.RATE_LIMITED;
  return (error.errorCode && AUTH_ERROR_MESSAGES[error.errorCode]) || fallback;
}
