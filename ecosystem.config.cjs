// ecosystem.config.cjs — Cấu hình PM2 (chế độ fork, 1 tiến trình cho IIS ARR)
// Tham chiếu: docs/ARCHITECTURE.md Mục 2.3, 3.3, 5 & docs/PROJECT-RULES.md Mục 4.1
// TUYỆT ĐỐI KHÔNG ghi IP máy chủ, tên tài khoản hay mật khẩu SQL Server vào file này.
// Toàn bộ thông tin kết nối DB và SESSION_SECRET được đọc tự động từ file .env trên máy chủ.

module.exports = {
  apps: [
    {
      name: "QuanLyThietBiCNTT",
      script: "./server/src/server.js",
      exec_mode: "fork",
      instances: 1, // Chạy đúng 1 instance vì dùng IIS ARR & Touch Throttling Session 5 phút
      watch: false,
      kill_timeout: 15000, // Khớp với quy trình Graceful Shutdown 15 giây (ARCHITECTURE.md 2.3)
      env: {
        NODE_ENV: "production",
        PORT: 3000,
        APP_BASE_PATH: "/QuanLyThietBiCNTT",
        App_Base_Path: "/QuanLyThietBiCNTT"
      }
    }
  ]
};
