# KOL Hub — Design system

KOL Hub là marketplace để tìm nhà sáng tạo và đặt chiến dịch. **Airbnb là cảm hứng về màu sắc:** đỏ san hô Rausch trên nền trắng, chữ graphite. **Aster UI cung cấp hành vi tương tác:** focus, bàn phím, trạng thái nhấn và chuyển động. Ảnh hồ sơ vẫn là nội dung chính; không thay bố cục marketplace bằng giao diện mặc định của Aster.

## 1. Bảng màu

Nguồn token: [`app/globals.css`](app/globals.css). Dùng token thay vì ghi mã màu ở từng màn hình.

| Vai trò | Token CSS | Màu | Sử dụng |
| --- | --- | --- | --- |
| Rausch | `--brand-red` | `#FF5A5F` | Dấu thương hiệu, chi tiết nhấn; dùng graphite nếu có chữ trên nền này |
| CTA chính | `--primary` / `--brand-red-action` | `#D71920` | Nút chính với chữ trắng; tương phản khoảng 5,19:1 |
| Hover, pressed, focus | `--brand-red-pressed` / `--focus-outer` | `#B7151B` | Hover/pressed của CTA, viền focus bàn phím |
| Canvas | `--canvas` | `#FFFFFF` | Điều hướng, thẻ, form và popover |
| Nền trang / nền phụ | `--surface-soft` / `--surface-card` | `#FAFAFA` / `#F7F7F7` | Phân vùng không cạnh tranh với ảnh |
| Nền tương tác phụ | `--secondary-bg` | `#EBEBEB` | Hover và nền điều khiển phụ |
| Tiêu đề / nội dung / metadata | `--ink` / `--body-text` / `--mute` | `#222222` / `#333333` / `#6A6A6A` | Phân cấp bằng cỡ chữ và độ đậm trước khi dùng màu |
| Viền | `--hairline` | `#DDDDDD` | Viền mảnh, đường ngăn |
| Ngữ nghĩa | `--error` / `--success-deep` | `#9E0A0A` / `#103C25` | Trạng thái lỗi và thành công; luôn kèm nhãn hoặc biểu tượng |

`pin-red`, `btn-pin-*` và các tên `pin-*` là alias tương thích cho giao diện cũ, không phải bảng màu riêng. Với nút Aster, `variant="accent"` là CTA đỏ; `variant="primary"` là graphite, phù hợp với lựa chọn đang bật như Lưới/Bảng. Mỗi nhóm hành động chỉ có một CTA chính. Không dùng trắng cỡ nhỏ trên Rausch thuần.

## 2. Chữ, bố cục và hình ảnh

- **Inter** cho nội dung tiếng Việt và điều khiển; **Manrope** cho tiêu đề. Cỡ tham chiếu: 14–16px nội dung, 12–14px metadata, 22–28px tiêu đề khu vực. Hero có thể lên 70px desktop và xuống khoảng 44px trên điện thoại.
- Giữ vùng nội dung chính tối đa khoảng 1280px, lề ngang 16px mobile / 24px desktop; dùng nhịp 8px, khoảng cách khu vực lớn 32–64px. Thanh lọc phải tự xuống dòng, không gây tràn ngang trang.
- Thẻ hồ sơ dùng góc 16px; ảnh lớn và modal có thể dùng góc 32px. Ô tìm kiếm, bộ lọc, CTA chính và avatar dùng dạng pill/tròn. Bảng rộng được cuộn ngang bên trong vùng bảng.
- Ảnh lưới hồ sơ giữ tỉ lệ 4:5; dùng `MediaImage` cho ảnh có thể tải lỗi. Khi thiếu ảnh đại diện hoặc nguồn trả lỗi, hiển thị chữ cái đầu của tên thay vì biểu tượng ảnh hỏng. Giữ kích thước khung để bố cục không nhảy.

## 3. Dùng Aster UI

Cài bản đã ghim: `pnpm add --save-exact @fangxinyan/aster-ui@0.6.0`. Import từ `@fangxinyan/aster-ui/core`, hoặc `ui-pro` cho biểu đồ. [`app/globals.css`](app/globals.css) nạp `core.css` và `ui-pro.css` vào lớp `aster` trước các tiện ích Tailwind; không nạp toàn bộ `styles.css` của Aster.

[`components/aster-ui-provider.tsx`](components/aster-ui-provider.tsx) ánh xạ token `--af-*` sang palette KOL Hub, giữ giao diện sáng và tắt lưu theme riêng của thư viện. Dùng props và token trước khi viết CSS override. Các adapter trong `components/ui/` và `components/aster-*` chạy trên Aster, giữ lại kích thước, bộ lọc, dữ liệu và hành vi form của các màn hiện có. Component mới dùng API Aster trực tiếp nếu không cần adapter.

| Nhu cầu | Component ưu tiên | Quy ước |
| --- | --- | --- |
| CTA, nút phụ, nút biểu tượng | `AfButton` | `size="lg"` = 44px trong KOL Hub. CTA dùng `variant="accent"` + `className="kol-action"`. Với Next.js `Link`, dùng `asChild` để giữ liên kết thật. Nút chỉ có icon cần `aria-label`. |
| Tìm kiếm | `AfInput` | Có nhãn truy cập, biểu tượng trang trí `aria-hidden`. Khi Enter điều hướng, dùng `onPressEnter` để tránh gửi nhầm trong lúc nhập bằng IME. |
| Danh mục, thứ tự sắp xếp | `AfSelect` | Dùng giá trị có kiểm soát và nhãn tiếng Việt. Kiểm tra phím mũi tên, Enter, Escape và focus sau khi đóng. |
| Tab, phân trang, FAQ và breadcrumb | `AfTabs`, `AfPagination`, `AfAccordion`, `AfBreadcrumb` | Dùng khóa ổn định; adapter phân trang chuyển từ chỉ số 0 của API sang chỉ số 1 của Aster. |
| Ngày, gợi ý ngân sách và lựa chọn | `AfDatePicker`, `AfDateRangePicker`, `AfAutoComplete`, `AfCheckbox`, `AfRadio` | Giữ validation hiện hữu và định dạng `YYYY-MM-DD` theo ngày địa phương khi gửi API. |
| Hộp thoại, ngăn trượt, phản hồi | `AfModal`, `AfDrawer`, `AfTooltip`, `AfAlert`, `afModal`, `afMessage` | Hộp thoại có tên truy cập. Khi xác nhận hành động, chỉ gọi API sau khi người dùng đồng ý. |
| Dữ liệu, trạng thái và avatar | `AfTable`, `AfLineChart`, `AfMeterBar`, `AfCard`, `AfSkeleton`, `AfBadge`, `AfAvatar` | Bảng dùng định danh hàng ổn định; biểu đồ gồm đường/diện tích, thanh ngang theo kỳ và tỷ lệ trạng thái. Giá trị phải đọc được không chỉ qua màu. |

Aster là thư viện component UI chính cho cả giao diện công khai, tài khoản, chiến dịch, đặt lịch, ví, AI và quản trị. Radix/shadcn, Sonner, Recharts, React Day Picker và các bộ component cũ không còn được dùng. Giữ HTML ngữ nghĩa cho `form`, `label` và các cấu trúc nội dung; giữ input chọn tệp của trình duyệt (mở qua nút Aster), iframe/media nhúng, routing của Next.js và logic nghiệp vụ hiện có.

## 4. Chuyển động và khả năng truy cập

- Ưu tiên chuyển động có mục đích: phản hồi khi nhấn, mở bộ lọc và thay đổi trạng thái. Dùng mặc định của Aster; với hiệu ứng tự viết, phản hồi hover/focus khoảng 90–160ms, chuyển trạng thái khoảng 140–240ms. Không thêm hiệu ứng khiến người dùng phải đợi thao tác.
- Tôn trọng `prefers-reduced-motion`; trạng thái được chọn, đang tải và có lỗi phải hiểu được ngay cả khi không có chuyển động hoặc không phân biệt được màu sắc.
- Giữ focus ring thấy rõ và vùng chạm khoảng 44px cho điều khiển chính. Dùng `aria-pressed` cho lựa chọn Lưới/Bảng; không dùng màu làm tín hiệu duy nhất.
- Khi chuyển component, kiểm tra bằng bàn phím và ở viewport mobile. Giữ nguyên đường dẫn, query, validation và quyền truy cập; chạy kiểm thử trình duyệt cho luồng đã đổi.
