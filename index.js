// --- PHẦN 1: KHAI BÁO CÁC THƯ VIỆN CẦN THIẾT ---
// Nạp các biến môi trường từ file .env (phải đặt ở dòng đầu tiên)
require('dotenv').config(); 

const express = require('express');
const path = require('path');
const mongoose = require('mongoose'); // Để làm việc với MongoDB
const multer = require('multer');     // Để xử lý upload file
const xlsx = require('xlsx');         // Để đọc file Excel
const session = require('express-session'); // Để quản lý đăng nhập

// --- PHẦN 2: KHỞI TẠO ỨNG DỤNG VÀ CÁC HẰNG SỐ ---
const app = express();
const PORT = process.env.PORT || 3000; // Sử dụng cổng của Render hoặc 3000 ở máy bạn

// Danh sách tài khoản Admin được quy định sẵn
const adminAccounts = [
    { username: 'PhanNguyenThinh', password: 'phannguyenthinh' },
    { username: 'HuynhLeNgocMy', password: 'huynhlengocmy' }
];

// --- PHẦN 3: KẾT NỐI ĐẾN CƠ SỞ DỮ LIỆU MONGODB ATLAS ---
mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('Kết nối đến MongoDB Atlas thành công!'))
    .catch(err => console.error('Lỗi kết nối MongoDB:', err));

// --- PHẦN 4: ĐỊNH NGHĨA CẤU TRÚC DỮ LIỆU (SCHEMA & MODEL) ---
// Schema là bản thiết kế cho dữ liệu của một thí sinh trong database
const thiSinhSchema = new mongoose.Schema({
    so_bao_danh: { type: String, required: true, unique: true },
    ho_ten: { type: String, required: true },
    diem_khoi_hanh: { type: Number, default: 0 },
    diem_vuot_chuong_ngai_vat: { type: Number, default: 0 },
    tong_diem: { type: Number, default: 0 }
});
// Model là công cụ để chúng ta tương tác với collection 'thisinhs'
const ThiSinh = mongoose.model('ThiSinh', thiSinhSchema);


// --- PHẦN 5: CẤU HÌNH CÁC MIDDLEWARE ---
// Cấu hình Session để ghi nhớ trạng thái đăng nhập
app.use(session({
    secret: 'day-la-mot-chuoi-bi-mat-rat-an-toan-va-khong-the-doan', // Bạn nên đổi chuỗi này
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // Session tồn tại trong 1 ngày
}));

// Cấu hình EJS làm view engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Cấu hình để phục vụ các file tĩnh (CSS, JS, ảnh) từ thư mục 'public'
app.use(express.static(path.join(__dirname, 'public')));

// Cấu hình để đọc dữ liệu từ form
app.use(express.urlencoded({ extended: true }));

// Cấu hình Multer để xử lý upload file
const upload = multer({ storage: multer.memoryStorage() });


// --- PHẦN 6: MIDDLEWARE BẢO VỆ CÁC TRANG ADMIN ---
const requireLogin = (req, res, next) => {
    if (req.session && req.session.loggedIn) {
        return next(); // Nếu đã đăng nhập, cho phép đi tiếp
    } else {
        return res.redirect('/login'); // Nếu chưa, chuyển hướng về trang đăng nhập
    }
};

// --- PHẦN 7: ĐỊNH NGHĨA CÁC ROUTE (ĐƯỜNG DẪN) ---

// === Các Route công khai (Người dùng) ===
app.get('/', (req, res) => res.render('index'));

app.post('/tracuu', async (req, res) => {
    try {
        const { so_bao_danh, ho_ten } = req.body;
        const thiSinhTimThay = await ThiSinh.findOne({ so_bao_danh: so_bao_danh, ho_ten: ho_ten });
        if (thiSinhTimThay) {
            const diemCaoHon = await ThiSinh.countDocuments({ tong_diem: { $gt: thiSinhTimThay.tong_diem } });
            res.render('ketqua', { thiSinh: thiSinhTimThay, xepHang: diemCaoHon + 1, error: null });
        } else {
            res.render('ketqua', { thiSinh: null, xepHang: null, error: 'Không tìm thấy thông tin. Vui lòng kiểm tra lại!' });
        }
    } catch (error) {
        console.error("Lỗi khi tra cứu:", error);
        res.status(500).send("Đã có lỗi xảy ra phía máy chủ.");
    }
});

// === Các Route cho việc Đăng nhập / Đăng xuất ===
app.get('/login', (req, res) => {
    if (req.session && req.session.loggedIn) {
        return res.redirect('/admin');
    }
    res.render('login', { error: req.query.error });
});

app.post('/login', (req, res) => {
    const { username, password } = req.body;
    const account = adminAccounts.find(acc => acc.username === username && acc.password === password);
    if (account) {
        req.session.loggedIn = true;
        res.redirect('/admin');
    } else {
        res.redirect('/login?error=1');
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/login');
    });
});

// === Các Route của Admin (được bảo vệ bởi requireLogin) ===
app.get('/admin', requireLogin, async (req, res) => {
    try {
        const danhSachThiSinh = await ThiSinh.find({}).sort({ tong_diem: -1 });
        res.render('admin', { danhSachThiSinh: danhSachThiSinh });
    } catch (error) {
        console.error("Lỗi khi lấy danh sách thí sinh:", error);
        res.status(500).send("Đã có lỗi xảy ra phía máy chủ.");
    }
});

app.post('/admin/add', requireLogin, async (req, res) => {
    try {
        const { so_bao_danh, ho_ten, diem_khoi_hanh, diem_vuot_chuong_ngai_vat } = req.body;
        const diemKH = parseInt(diem_khoi_hanh);
        const diemVCNV = parseInt(diem_vuot_chuong_ngai_vat);
        const newThiSinh = new ThiSinh({ so_bao_danh, ho_ten, diem_khoi_hanh: diemKH, diem_vuot_chuong_ngai_vat: diemVCNV, tong_diem: diemKH + diemVCNV });
        await newThiSinh.save();
    } catch (error) {
        if (error.code === 11000) {
            console.log("Lỗi: Số báo danh đã tồn tại!");
        } else {
            console.error("Lỗi khi thêm thí sinh:", error);
        }
    }
    res.redirect('/admin');
});

app.post('/admin/delete/:id', requireLogin, async (req, res) => {
    try {
        await ThiSinh.findByIdAndDelete(req.params.id);
    } catch (error) {
        console.error("Lỗi khi xóa thí sinh:", error);
    }
    res.redirect('/admin');
});

app.get('/download-sample', requireLogin, (req, res) => {
    res.download(path.join(__dirname, 'public', 'samples', 'mau_nhap_lieu.xlsx'));
});

app.post('/admin/upload', requireLogin, upload.single('excelFile'), async (req, res) => {
    if (!req.file) {
        return res.status(400).send('Vui lòng chọn một file Excel.');
    }
    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const dataFromExcel = xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
        const newThiSinhs = dataFromExcel.map(row => {
            const diemKH = parseInt(row.diem_khoi_hanh) || 0;
            const diemVCNV = parseInt(row.diem_vuot_chuong_ngai_vat) || 0;
            return {
                so_bao_danh: row.so_bao_danh?.toString(),
                ho_ten: row.ho_ten || 'Không có tên',
                diem_khoi_hanh: diemKH,
                diem_vuot_chuong_ngai_vat: diemVCNV,
                tong_diem: diemKH + diemVCNV
            };
        }).filter(ts => ts.so_bao_danh); // Lọc ra những dòng không có SBD

        if (newThiSinhs.length > 0) {
            // "ordered: false" sẽ cố gắng chèn tất cả, bỏ qua những SBD đã tồn tại mà không dừng lại
            await ThiSinh.insertMany(newThiSinhs, { ordered: false });
        }
    } catch (error) {
        // Lỗi trùng SBD sẽ được bắt ở đây nhưng chúng ta đã cho phép nó tiếp tục
        if (error.code !== 11000) {
            console.error("Lỗi xử lý file Excel:", error);
        } else {
            console.log("Đã bỏ qua các SBD bị trùng trong file Excel.");
        }
    }
    res.redirect('/admin');
});


// --- PHẦN 8: KHỞI ĐỘNG SERVER ---
app.listen(PORT, () => {
    console.log(`Server đang chạy tại http://localhost:${PORT}`);
});