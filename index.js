const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const xlsx = require('xlsx');
const session = require('express-session'); // Thư viện session mới

const app = express();
const PORT = 3000;

// --- 1. Cấu hình Session ---
app.use(session({
    secret: 'day-la-mot-chuoi-bi-mat-rat-dai-khong-doan-duoc', // Thay đổi chuỗi này thành của riêng bạn
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // Cookie tồn tại trong 1 ngày
}));

// --- 2. Danh sách tài khoản Admin ---
const adminAccounts = [
    { username: 'PhanNguyenThinh', password: 'phannguyenthinh' },
    { username: 'HuynhLeNgocMy', password: 'huynhlengocmy' }
];

// --- Cấu hình Middleware (giữ nguyên) ---
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// --- Logic đọc/ghi File JSON (giữ nguyên) ---
const dbPath = path.join(__dirname, 'database.json');
function getThiSinh() { try { if (!fs.existsSync(dbPath)) return []; const data = fs.readFileSync(dbPath); return JSON.parse(data); } catch (error) { return []; } }
function saveThiSinh(data) { fs.writeFileSync(dbPath, JSON.stringify(data, null, 2)); }


// --- 3. Middleware bảo vệ các trang Admin ---
const requireLogin = (req, res, next) => {
    if (req.session && req.session.loggedIn) {
        return next(); // Nếu đã đăng nhập, cho phép đi tiếp
    } else {
        return res.redirect('/login'); // Nếu chưa, chuyển hướng về trang đăng nhập
    }
};

// --- 4. Định tuyến (Routes) - Đã cập nhật ---

// === Trang người dùng (công khai) ===
app.get('/', (req, res) => { res.render('index'); });
app.post('/tracuu', (req, res) => {
    const { so_bao_danh, ho_ten } = req.body;
    const allThiSinh = getThiSinh();
    const thiSinhTimThay = allThiSinh.find(ts => ts.so_bao_danh === so_bao_danh && ts.ho_ten.toLowerCase() === ho_ten.toLowerCase());
    if (thiSinhTimThay) { const diemCaoHon = allThiSinh.filter(ts => ts.tong_diem > thiSinhTimThay.tong_diem).length; const xepHang = diemCaoHon + 1; res.render('ketqua', { thiSinh: thiSinhTimThay, xepHang: xepHang, error: null }); } else { res.render('ketqua', { thiSinh: null, xepHang: null, error: 'Không tìm thấy thông tin. Vui lòng kiểm tra lại!' }); }
});

// === Các Route cho Đăng nhập / Đăng xuất ===
app.get('/login', (req, res) => {
    // Nếu đã đăng nhập rồi mà vào lại /login thì chuyển thẳng đến /admin
    if (req.session && req.session.loggedIn) {
        return res.redirect('/admin');
    }
    // Lấy query 'error' từ URL để truyền vào file EJS
    res.render('login', { error: req.query.error });
});

app.post('/login', (req, res) => {
    const { username, password } = req.body;
    // Tìm tài khoản trong danh sách
    const account = adminAccounts.find(acc => acc.username === username && acc.password === password);
    if (account) {
        req.session.loggedIn = true; // Lưu trạng thái đăng nhập vào session
        req.session.username = username;
        res.redirect('/admin');
    } else {
        res.redirect('/login?error=1'); // Thêm query 'error=1' vào URL để hiển thị lỗi
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy(err => { // Hủy session
        if (err) { return console.log(err); }
        res.redirect('/login');
    });
});

// === Các trang Admin (ĐÃ ĐƯỢC BẢO VỆ) ===
// Tất cả các route admin từ đây trở xuống đều phải đi qua middleware 'requireLogin'
app.get('/admin', requireLogin, (req, res) => { const allThiSinh = getThiSinh(); allThiSinh.sort((a, b) => b.tong_diem - a.tong_diem); res.render('admin', { danhSachThiSinh: allThiSinh }); });
app.post('/admin/add', requireLogin, (req, res) => {
    const { so_bao_danh, ho_ten, diem_khoi_hanh, diem_vuot_chuong_ngai_vat } = req.body;
    const allThiSinh = getThiSinh();
    if (allThiSinh.some(ts => ts.so_bao_danh === so_bao_danh)) { console.log("Lỗi: Số báo danh đã tồn tại!"); return res.redirect('/admin'); }
    const diemKH = parseInt(diem_khoi_hanh), diemVCNV = parseInt(diem_vuot_chuong_ngai_vat);
    const newThiSinh = { id: Date.now().toString(), so_bao_danh, ho_ten, diem_khoi_hanh: diemKH, diem_vuot_chuong_ngai_vat: diemVCNV, tong_diem: diemKH + diemVCNV };
    allThiSinh.push(newThiSinh); saveThiSinh(allThiSinh); res.redirect('/admin');
});
app.post('/admin/delete/:id', requireLogin, (req, res) => { const { id } = req.params; let allThiSinh = getThiSinh(); const updatedList = allThiSinh.filter(ts => ts.id !== id); saveThiSinh(updatedList); res.redirect('/admin'); });
app.get('/download-sample', requireLogin, (req, res) => { const filePath = path.join(__dirname, 'public', 'samples', 'mau_nhap_lieu.xlsx'); res.download(filePath); });
app.post('/admin/upload', requireLogin, upload.single('excelFile'), (req, res) => {
    if (!req.file) return res.status(400).send('Vui lòng chọn một file Excel.');
    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' }); const sheetName = workbook.SheetNames[0]; const worksheet = workbook.Sheets[sheetName]; const dataFromExcel = xlsx.utils.sheet_to_json(worksheet); const allThiSinh = getThiSinh(); const sbdDaTonTai = new Set(allThiSinh.map(ts => ts.so_bao_danh)); let soThiSinhMoi = 0;
        dataFromExcel.forEach(row => {
            const sbd = row.so_bao_danh?.toString();
            if (sbd && !sbdDaTonTai.has(sbd)) {
                const diemKH = parseInt(row.diem_khoi_hanh) || 0; const diemVCNV = parseInt(row.diem_vuot_chuong_ngai_vat) || 0;
                const newThiSinh = { id: Date.now().toString() + Math.random(), so_bao_danh: sbd, ho_ten: row.ho_ten || 'Không có tên', diem_khoi_hanh: diemKH, diem_vuot_chuong_ngai_vat: diemVCNV, tong_diem: diemKH + diemVCNV };
                allThiSinh.push(newThiSinh); sbdDaTonTai.add(sbd); soThiSinhMoi++;
            }
        });
        if (soThiSinhMoi > 0) { saveThiSinh(allThiSinh); }
        res.redirect('/admin');
    } catch (error) { console.error("Lỗi xử lý file Excel:", error); res.status(500).send("Lỗi xử lý file Excel."); }
});

// --- Khởi động Server ---
app.listen(PORT, () => { console.log(`Server đang chạy tại http://localhost:${PORT}`); });