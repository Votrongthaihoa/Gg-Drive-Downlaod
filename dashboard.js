// ==========================================
// GOOGLE DRIVE DOWNLOADER PRO - DASHBOARD JS
// ==========================================

let currentVideoList = [];

document.addEventListener('DOMContentLoaded', () => {
    
    // Nút sự kiện
    document.getElementById("btnScan").addEventListener("click", handleSingleScan);
    document.getElementById("btnScanFolder").addEventListener("click", handleFolderScan);
    document.getElementById("btnScanList").addEventListener("click", handleListScan); // Sự kiện mới
    document.getElementById("btnDownloadAll").addEventListener("click", handleDownloadAllSequence);

    // Nút Copy IDM
    document.getElementById("btnCopyBatch").addEventListener("click", () => {
        const box = document.getElementById("batch-textarea");
        if (!box.value) { alert("Chưa có link!"); return; }
        box.select();
        document.execCommand("copy");
        alert("✅ Đã copy toàn bộ link!\n\n👉 Vào IDM -> Tasks -> Add batch download from clipboard.");
    });

    // Chuyển đổi chế độ (Single / Folder / List)
    document.querySelectorAll('input[name="mode"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            const mode = e.target.value;
            document.getElementById("mode-single").style.display = mode === 'single' ? 'flex' : 'none';
            document.getElementById("mode-folder").style.display = mode === 'folder' ? 'flex' : 'none';
            document.getElementById("mode-list").style.display = mode === 'list' ? 'flex' : 'none';
            resetUI();
        });
    });

    // Enter để scan
    document.getElementById("linkInput").addEventListener("keypress", (e) => {
        if (e.key === "Enter") document.getElementById("btnScan").click();
    });
});

// --- UI HELPERS ---
function resetUI() {
    document.getElementById("result-area").style.display = "none";
    document.getElementById("error").innerText = "";
    document.getElementById("loading").style.display = "none";
    document.getElementById("scan-log").innerHTML = "";
    document.getElementById("video-list").innerHTML = "";
    document.getElementById("batch-textarea").value = "";
    document.getElementById("total-videos").innerText = "0";
    currentVideoList = [];
}

function showLoading(show, msg = "") {
    const el = document.getElementById("loading");
    el.style.display = show ? "block" : "none";
    if (msg) el.innerText = "⏳ " + msg;
}

function log(msg) {
    const logDiv = document.getElementById("scan-log");
    const p = document.createElement("div");
    p.className = "log-item";
    p.innerText = msg;
    logDiv.prepend(p);
}

// --- 1. SINGLE SCAN ---
async function handleSingleScan() {
    resetUI();
    const url = document.getElementById("linkInput").value.trim();
    if (!url) { document.getElementById("error").innerText = "Vui lòng nhập link!"; return; }

    showLoading(true, "Đang xử lý...");
    try {
        const docId = getDocIdFromUrl(url);
        if (!docId) throw new Error("Link không hợp lệ.");

        const videos = await getLinkVideoGDriveFromDocId(docId);
        if (!videos?.length) throw new Error("Không lấy được link tải.");

        videos.sort((a, b) => getQualityScore(b.quality) - getQualityScore(a.quality));
        renderVideoList([{ id: docId, name: videos[0].name || "Video", bestLink: videos[0] }]);

    } catch (e) {
        document.getElementById("error").innerText = "Lỗi: " + e.message;
    } finally { showLoading(false); }
}

// --- 2. LIST SCAN (MỚI: DÁN NHIỀU LINK) ---
async function handleListScan() {
    resetUI();
    const rawText = document.getElementById("listInput").value;
    if (!rawText.trim()) { document.getElementById("error").innerText = "Vui lòng dán danh sách link!"; return; }

    // Tách dòng và lọc link trống
    const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    const validLinks = lines.filter(l => getDocIdFromUrl(l) !== null);

    if (validLinks.length === 0) { document.getElementById("error").innerText = "Không tìm thấy link Google Drive hợp lệ nào."; return; }

    showLoading(true, `Tìm thấy ${validLinks.length} link. Bắt đầu quét...`);
    const btn = document.getElementById("btnScanList");
    btn.disabled = true;

    const results = [];
    
    // Lặp qua từng link
    for (let i = 0; i < validLinks.length; i++) {
        const url = validLinks[i];
        const docId = getDocIdFromUrl(url);
        
        showLoading(true, `Đang xử lý ${i + 1}/${validLinks.length}...`);

        try {
            const videoInfo = await getLinkVideoGDriveFromDocId(docId);
            if (videoInfo && videoInfo.length > 0) {
                videoInfo.sort((a, b) => getQualityScore(b.quality) - getQualityScore(a.quality));
                const best = videoInfo[0];
                results.push({ id: docId, name: best.name, bestLink: best });
                log(`✅ Link ${i+1}: OK - ${best.name}`);
            } else {
                log(`⚠️ Link ${i+1}: Thất bại (Không quyền/Lỗi file)`);
            }
        } catch (e) {
            log(`❌ Link ${i+1}: Lỗi - ${e.message}`);
        }

        // Delay 300ms chống spam
        await new Promise(r => setTimeout(r, 300));
    }

    if (results.length > 0) renderVideoList(results);
    else document.getElementById("error").innerText = "Không tải được video nào từ danh sách.";

    showLoading(false);
    btn.disabled = false;
}

// --- 3. FOLDER SCAN ---
async function handleFolderScan() {
    resetUI();
    const btn = document.getElementById("btnScanFolder");
    showLoading(true, "Đang tìm tab Drive...");
    btn.disabled = true;

    try {
        const tabs = await chrome.tabs.query({url: "https://drive.google.com/*"});
        const driveTabs = tabs.filter(t => !t.url.includes("dashboard.html"));

        if (driveTabs.length === 0) throw new Error("Hãy mở tab Google Drive chứa folder cần tải.");
        
        const scriptRes = await chrome.scripting.executeScript({
            target: { tabId: driveTabs[0].id },
            func: () => {
                const els = document.querySelectorAll("[role='main'] [data-id]");
                return Array.from(els).map(el => {
                    const n = el.querySelector(".KL4NAf") || el.querySelector("[aria-label]") || el; 
                    return { id: el.dataset.id, name: n.innerText || n.getAttribute("aria-label") || "File" };
                });
            }
        });

        const files = scriptRes?.[0]?.result || [];
        const uniqueFiles = [...new Map(files.map(i => [i.id, i])).values()]; // Khử trùng ID

        if (uniqueFiles.length === 0) throw new Error("Không thấy file. Hãy cuộn chuột ở tab Drive để load danh sách.");

        const results = [];
        for (let i = 0; i < uniqueFiles.length; i++) {
            showLoading(true, `Quét folder: ${i+1}/${uniqueFiles.length}: ${uniqueFiles[i].name}`);
            try {
                const info = await getLinkVideoGDriveFromDocId(uniqueFiles[i].id);
                if (info?.length) {
                    info.sort((a, b) => getQualityScore(b.quality) - getQualityScore(a.quality));
                    results.push({ id: uniqueFiles[i].id, name: uniqueFiles[i].name, bestLink: info[0] });
                    log(`✅ OK: ${uniqueFiles[i].name}`);
                }
            } catch (e) {}
            await new Promise(r => setTimeout(r, 200));
        }

        if (results.length > 0) renderVideoList(results);
        else throw new Error("Không tìm thấy video nào.");

    } catch (e) { document.getElementById("error").innerText = "Lỗi: " + e.message; }
    finally { showLoading(false); btn.disabled = false; }
}

// --- RENDER & DOWNLOAD ---
function renderVideoList(items) {
    currentVideoList = items;
    const listDiv = document.getElementById("video-list");
    const batchArea = document.getElementById("batch-textarea");
    
    listDiv.innerHTML = "";
    document.getElementById("total-videos").innerText = items.length;
    document.getElementById("result-area").style.display = "block";

    const batchLinks = items.map((item, idx) => {
        const safeName = item.name.replace(/[\\/:*?"<>|]/g, "_");
        
        // Render Card
        const div = document.createElement("div");
        div.className = "video-card";
        div.innerHTML = `
            <div style="flex-grow:1; margin-right:10px;">
                <div class="video-title" title="${item.name}">
                    <span style="color:#999; font-size:12px; margin-right:5px;">#${idx + 1}</span>${item.name}
                </div>
                <div class="video-meta">
                    <span style="color:#27ae60; border:1px solid; padding:0 4px; border-radius:3px; font-size:11px">${item.bestLink.quality}</span>
                </div>
            </div>
            <button class="btn btn-dl" data-url="${item.bestLink.url}" data-name="${safeName}">📥 Tải</button>
        `;
        listDiv.appendChild(div);

        // Link IDM
        return item.bestLink.url + "&title=" + encodeURIComponent(safeName);
    });

    batchArea.value = batchLinks.join("\n");

    // Event Tải Lẻ
    document.querySelectorAll(".btn-dl").forEach(b => {
        b.addEventListener("click", (e) => {
            const t = e.target;
            chrome.runtime.sendMessage({ action: "triggerDownload", url: t.dataset.url, filename: t.dataset.name });
        });
    });
}

async function handleDownloadAllSequence() {
    if (!currentVideoList.length) return;
    const btn = document.getElementById("btnDownloadAll");
    btn.disabled = true;
    const oldText = btn.innerText;

    if (!confirm(`Tải ${currentVideoList.length} video?\nChọn 'Allow' nếu trình duyệt hỏi quyền tải nhiều file.`)) {
        btn.disabled = false; return;
    }

    for (let i = 0; i < currentVideoList.length; i++) {
        btn.innerText = `⏳ Đang tải ${i+1}/${currentVideoList.length}...`;
        const item = currentVideoList[i];
        const safeName = item.name.replace(/[\\/:*?"<>|]/g, "_");
        chrome.runtime.sendMessage({ action: "triggerDownload", url: item.bestLink.url, filename: safeName });
        await new Promise(r => setTimeout(r, 1500));
    }
    btn.innerText = "✅ Hoàn tất!";
    setTimeout(() => { btn.disabled = false; btn.innerText = oldText; }, 3000);
}

// --- CORE API ---
function getDocIdFromUrl(url) {
    const match = url.match(/[-\w]{25,}(?!.*[-\w]{25,})/);
    return match ? match[0] : null;
}

function getQualityScore(q) {
    if (!q) return 0;
    const s = q.toString().toLowerCase();
    if (s.includes("4k") || s.includes("2160")) return 2160;
    if (s.includes("1080")) return 1080;
    if (s.includes("720")) return 720;
    if (s.includes("480")) return 480;
    if (s.includes("360")) return 360;
    return 0;
}

async function getLinkVideoGDriveFromDocId(docid) {
    const parse = (t) => { let r={}; new URLSearchParams(t).forEach((v,k)=>r[k]=v); return r; };
    for (let u of ["", 0, 1, 2]) {
        try {
            let res = await fetch(`https://drive.google.com/${u!==""?`u/${u}/`:""}get_video_info?docid=${docid}`);
            let json = parse(await res.text());
            if (json.status === "fail") continue;
            if (json.url_encoded_fmt_stream_map) {
                return json.url_encoded_fmt_stream_map.split(",").map(s => {
                    let d = parse(s);
                    return { name: json.title?.replace(/\+/g, " "), quality: d.quality, url: d.url };
                });
            }
        } catch (e) {}
    }
    return null;
}