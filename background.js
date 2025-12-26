const namingQueue = new Map();

// Hàm làm sạch tên file (xóa ký tự đặc biệt)
function sanitizeFilename(name) {
  // Thay thế ký tự cấm của Windows/Linux bằng dấu gạch dưới
  let safeName = name.replace(/[\\/:*?"<>|]/g, "_").trim();
  if (safeName.length > 200) safeName = safeName.substring(0, 200);
  // Đảm bảo luôn có đuôi .mp4
  if (!safeName.toLowerCase().endsWith(".mp4")) safeName += ".mp4";
  return safeName;
}

// Lắng nghe lệnh từ Dashboard gửi sang
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "triggerDownload") {
    const cleanName = sanitizeFilename(request.filename);
    
    // Lưu tạm tên file mong muốn vào hàng đợi
    namingQueue.set(request.url, cleanName);
    
    // Bắt đầu tải
    chrome.downloads.download({ url: request.url, saveAs: false }, (downloadId) => {
      // Nếu lỗi (ví dụ user hủy), xóa khỏi hàng đợi để tránh rác bộ nhớ
      if (chrome.runtime.lastError) {
        console.error(chrome.runtime.lastError);
        namingQueue.delete(request.url);
      }
    });
  }
});

// Lắng nghe sự kiện Chrome xác định tên file
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (namingQueue.has(item.url)) {
    const newFilename = namingQueue.get(item.url);
    namingQueue.delete(item.url); // Xóa sau khi đã dùng
    
    // Đề xuất tên file mới cho Chrome
    suggest({ filename: newFilename, conflictAction: "uniquify" });
    return true;
  }
  return false;
});