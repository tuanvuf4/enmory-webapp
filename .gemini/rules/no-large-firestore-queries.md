# Quy tắc truy vấn Firestore: Không thực hiện query số lượng lớn

- **KHÔNG** tải toàn bộ collection hoặc query không giới hạn (`limit`) trên Firestore (ví dụ: không `getDocs(query(collection(db, 'items'), where('uid', '==', uid)))` để lọc ở client, không đặt `limit(500)` bừa bãi).
- Khi kiểm tra trùng lặp theo `origin` hoặc tìm kiếm đích danh:
  - Luôn query trực tiếp theo `origin` (dùng `where('origin', 'in', variants)` hoặc range prefix `>=` / `<=` kèm `limit` nhỏ) rồi lọc `uid` ở client nếu cần để tránh composite index và tránh đọc thừa document.
- Với danh sách phân trang hoặc tìm kiếm tổng quát, luôn đặt `limit` nhỏ đúng với số lượng hiển thị (ví dụ `limit <= 20..50`) hoặc đọc từ `localDb` (IndexedDB).
