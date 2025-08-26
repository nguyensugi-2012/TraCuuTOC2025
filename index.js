// --- PHẦN 1: KHAI BÁO CÁC THƯ VIỆN CẦN THIẾT ---
require('dotenv').config(); 
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const multer = require('multer');
const xlsx = require('xlsx');
const session = require('express-session');
const MongoStore = require('connect-mongo'); // THÊM DÒNG NÀY

// --- PHẦN 2: KHỞI TẠO ỨNG DỤNG VÀ CÁC HẰNG SỐ ---
const app = express();
const PORT = process.env.PORT || 3000;
const adminAccounts = [
    { username: 'PhanNguyenThinh', password: 'phannguyenthinh' },
    { username: 'HuynhLeNgocMy', password: 'huynhlengocmy' }
];

// --- PHẦN 3: KẾT NỐI ĐẾN CƠ SỞ DỮ LIỆU MONGODB ATLAS ---
const connectionPromise = mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('Kết nối đến MongoDB Atlas thành công!'))
    .catch(err => console.error('LỖI KẾT NỐI MONGODB:', err));

// --- PHẦN 4: ĐỊNH NGHĨA CẤU TRÚC DỮ LIỆU (SCHEMA & MODEL) ---
const thiSinhSchema = new mongoose.Schema({ /* ... schema giữ nguyên ... */ });
const ThiSinh = mongoose.model('ThiSinh', thiSinhSchema);

// --- PHẦN 5: CẤU HÌNH CÁC MIDDLEWARE ---

// CẬP NHẬT: Cấu hình Session để lưu trữ trong MongoDB
app.use(session({
    secret: 'day-la-mot-chuoi-bi-mat-rat-an-toan-va-khong-the-doan',
    resave: false,
    saveUninitialized: false, // Thay đổi thành false để tuân thủ thực hành tốt nhất
    store: MongoStore.create({ // Thêm "kho chứa" session vào MongoDB
        mongoUrl: process.env.MONGODB_URI,
        collectionName: 'sessions' // Tên của collection để lưu session
    }),
    cookie: { 
        maxAge: 24 * 60 * 60 * 1000 // Session tồn tại trong 1 ngày
    }
}));

// Các middleware khác giữ nguyên
app.set('view engine', 'ejs');
// ... (toàn bộ phần còn lại của file index.js giữ nguyên như phiên bản trước)
// ...
// --- PHẦN 6: MIDDLEWARE BẢO VỆ CÁC TRANG ADMIN ---
const requireLogin = (req, res, next) => {
    if (req.session && req.session.loggedIn) { return next(); }
    res.redirect('/login');
};

// --- PHẦN 7: ĐỊNH NGHĨA CÁC ROUTE (ĐƯỜNG DẪN) ---
// ... (tất cả các route của bạn giữ nguyên) ...
app.get('/', (req, res) => res.render('index'));
app.post('/tracuu', async (req, res) => {
    try {
        const { so_bao_danh, ho_ten } = req.body;
        const thiSinhTimThay = await ThiSinh.findOne({ so_bao_danh, ho_ten });
        if (thiSinhTimThay) {
            const diemCaoHon = await ThiSinh.countDocuments({ tong_diem: { $gt: thiSinhTimThay.tong_diem } });
            res.render('ketqua', { thiSinh: thiSinhTimThay, xepHang: diemCaoHon + 1, error: null });
        } else {
            res.render('ketqua', { thiSinh: null, xepHang: null, error: 'Không tìm thấy thông tin. Vui lòng kiểm tra lại!' });
        }
    } catch (error) { console.error("Lỗi khi tra cứu:", error); res.status(500).send("Đã có lỗi xảy ra phía máy chủ."); }
});
app.get('/login', (req, res) => { if (req.session && req.session.loggedIn) { return res.redirect('/admin'); } res.render('login', { error: req.query.error }); });
app.post('/login', (req, res) => {
    const { username, password } = req.body;
    const account = adminAccounts.find(acc => acc.username === username && acc.password === password);
    if (account) { req.session.loggedIn = true; req.session.username = username; res.redirect('/admin'); } 
    else { res.redirect('/login?error=1'); }
});
app.get('/logout', (req, res) => { req.session.destroy(() => { res.redirect('/login'); }); });
app.get('/admin', requireLogin, async (req, res) => {
    try {
        const danhSachThiSinh = await ThiSinh.find({}).sort({ tong_diem: -1 });
        res.render('admin', { danhSachThiSinh: danhSachThiSinh });
    } catch (error) { console.error("Lỗi khi lấy danh sách thí sinh:", error); res.status(500).send("Đã xảy ra lỗi từ máy chủ khi tải danh sách."); }
});
app.post('/admin/add', requireLogin, async (req, res) => {
    try {
        const { so_bao_danh, ho_ten, diem_khoi_hanh, diem_vuot_chuong_ngai_vat } = req.body;
        const diemKH = parseInt(diem_khoi_hanh), diemVCNV = parseInt(diem_vuot_chuong_ngai_vat);
        const newThiSinh = new ThiSinh({ so_bao_danh, ho_ten, diem_khoi_hanh: diemKH, diem_vuot_chuong_ngai_vat: diemVCNV, tong_diem: diemKH + diemVCNV });
        await newThiSinh.save();
    } catch (error) { if (error.code !== 11000) console.error("Lỗi khi thêm thí sinh:", error); }
    res.redirect('/admin');
});
app.post('/admin/delete/:id', requireLogin, async (req, res) => {
    try { await ThiSinh.findByIdAndDelete(req.params.id); } 
    catch (error) { console.error("Lỗi khi xóa thí sinh:", error); }
    res.redirect('/admin');
});
app.get('/download-sample', requireLogin, (req, res) => res.download(path.join(__dirname, 'public', 'samples', 'mau_nhap_lieu.xlsx')));
app.post('/admin/upload', requireLogin, upload.single('excelFile'), async (req, res) => {
    if (!req.file) return res.status(400).send('Vui lòng chọn một file Excel.');
    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const dataFromExcel = xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
        const newThiSinhs = dataFromExcel.map(row => {
            const diemKH = parseInt(row.diem_khoi_hanh) || 0, diemVCNV = parseInt(row.diem_vuot_chuong_ngai_vat) || 0;
            return { so_bao_danh: row.so_bao_danh?.toString(), ho_ten: row.ho_ten || 'Không có tên', diem_khoi_hanh: diemKH, diem_vuot_chuong_ngai_vat: diemVCNV, tong_diem: diemKH + diemVCNV };
        }).filter(ts => ts.so_bao_danh);
        if (newThiSinhs.length > 0) await ThiSinh.insertMany(newThiSinhs, { ordered: false });
    } catch (error) { if (error.code !== 11000) { console.error("Lỗi xử lý file Excel:", error); } else { console.log("Đã bỏ qua các SBD bị trùng trong file Excel."); } }
    res.redirect('/admin');
});

// --- PHẦN 8: KHỞI ĐỘNG SERVER ---
app.listen(PORT, () => console.log(`Server đang chạy tại http://localhost:${PORT}`));