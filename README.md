# FoodLens AI — PWA Nhận diện món ăn & Dinh dưỡng

Ứng dụng Web tiến bộ (PWA) **FoodLens AI** cài đặt độc lập trên Android, iOS và máy tính. Cho phép quét camera trực tiếp, tải/kéo-thả/dán ảnh (`Ctrl+V`) hoặc thử ngay 3 món mẫu offline để nhận diện tên món, nguyên liệu, dinh dưỡng ước tính, nguồn bài viết thực tế (Google Search Grounding) và nút mở nhanh Google Search, Maps, YouTube.

## Tính năng chính
- **Đa nguồn ảnh:** Camera trực tiếp (`getUserMedia`, hỗ trợ đổi camera trước/sau), chọn tệp, kéo-thả, dán từ clipboard (`Ctrl+V`).
- **2 chế độ hoạt động:**
  - **Chế độ Mẫu:** chạy offline 100% với 3 món Việt (Phở Bò Tái Nạm, Bánh Mì Đặc Biệt, Cơm Tấm Sườn Bì Chả).
  - **AI Live:** gọi trực tiếp `gemini-2.5-flash` kèm `tools: [{ google_search: {} }]` bằng Gemini API Key do người dùng tự nhập (lưu cục bộ `localStorage`).
- **An toàn & nhẹ:** không dùng `alert()`/`confirm()`/`prompt()`, không hardcode API key, ảnh mẫu `< 110 KB`/ảnh, `sw.js` tuyệt đối không cache `generativelanguage.googleapis.com`.
- **Lịch sử cục bộ:** lưu tối đa 12 lượt quét kèm thumbnail nén trong `localStorage`.

## Cấu trúc thư mục
```text
.
├── index.html          # Toàn bộ giao diện & logic PWA (HTML/CSS/JS thuần, không CDN ngoài)
├── manifest.json       # Khai báo PWA standalone, icon 192/512 & maskable
├── sw.js               # Service Worker precache giao diện & ảnh mẫu, bypass API Gemini
├── icons/              # icon-192.png, icon-512.png, maskable, apple-touch-icon.png
├── assets/             # pho-bo.jpg, banh-mi.jpg, com-tam.jpg (< 150 KB/ảnh)
├── docs/PLAN.md        # Đặc tả, Design System và bản đồ phụ thuộc cục bộ
└── README.md
```

## Chạy cục bộ (Local)
```bash
python3 -m http.server 8080
```
Mở `http://localhost:8080` trên trình duyệt (Chrome/Edge hỗ trợ cài đặt PWA & Service Worker trực tiếp trên `localhost`).

## Thiết lập Gemini API Key (dùng chế độ AI Live)
1. Lấy khóa miễn phí tại Google AI Studio: `https://aistudio.google.com/apikey`.
2. Nhấn nút **API Key** trên thanh tiêu đề ứng dụng, dán khóa và chọn **Lưu & Bật AI Live**.
3. Khóa chỉ lưu trong `localStorage` của trình duyệt trên thiết bị của bạn và có thể xóa bất cứ lúc nào.

## Triển khai miễn phí (HTTPS để dùng Camera & PWA trên điện thoại)
- **Netlify Drop:** Nén/kéo thả toàn bộ thư mục dự án vào `https://app.netlify.com/drop` để nhận link HTTPS ngay.
- **Vercel:** Chạy `npx vercel --prod` trong thư mục dự án (hoặc kết nối repo GitHub, chọn preset *Other*, Output Directory `.`).
- **GitHub Pages:** Đẩy toàn bộ file lên repo GitHub &rarr; *Settings* &rarr; *Pages* &rarr; chọn branch `main`, thư mục `/ (root)` &rarr; *Save*.

## Cài đặt như App độc lập
- **Android (Chrome/Edge):** nhấn **Cài App** trên thanh tiêu đề hoặc menu `⋮` &rarr; *Cài đặt ứng dụng*.
- **iOS (Safari):** nhấn **Chia sẻ** &rarr; *Thêm vào Màn hình chính* (*Add to Home Screen*).
- **Máy tính (Chrome/Edge):** nhấn biểu tượng *Cài đặt* ở cuối thanh địa chỉ.
