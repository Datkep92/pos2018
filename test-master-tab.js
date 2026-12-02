// =====================================================================
// TEST: TAB MASTER (Quan ly POS)
// Nap code THAT tu master-config.js + master-user-manager.js vao sandbox
// voi Firebase/DOM gia lap.
// Chay: node test-master-tab.js
// =====================================================================
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var pass = 0, fail = 0;
function group(n) { console.log('\n=== ' + n + ' ==='); }
function eq(l, a, e) {
    if (a === e) { pass++; console.log('  PASS  ' + l + '  [' + JSON.stringify(a) + ']'); }
    else { fail++; console.log('  FAIL  ' + l + '  actual=' + JSON.stringify(a) + ' expected=' + JSON.stringify(e)); }
}
function ok(l, c, x) {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (x ? '  ' + x : '')); }
}
function has(l, hay, needle) {
    ok(l + ' (chua "' + needle + '")', String(hay).indexOf(needle) >= 0, 'actual=' + JSON.stringify(hay));
}

var MC_SRC = fs.readFileSync(path.join(__dirname, 'master-config.js'), 'utf8');
var MU_SRC = fs.readFileSync(path.join(__dirname, 'master-user-manager.js'), 'utf8');

// ---------- Firebase gia lap: store long nhau, ghi lai moi thao tac ----------
function clone(v) { return v === null || v === undefined ? null : JSON.parse(JSON.stringify(v)); }
function getPath(store, p) {
    var segs = String(p || '').split('/').filter(function (s) { return s !== ''; });
    var cur = store;
    for (var i = 0; i < segs.length; i++) {
        if (cur === null || typeof cur !== 'object') return null;
        cur = cur[segs[i]];
        if (cur === undefined) return null;
    }
    return cur === undefined ? null : cur;
}
function setPath(store, p, val) {
    var segs = String(p || '').split('/').filter(function (s) { return s !== ''; });
    if (!segs.length) {
        Object.keys(store).forEach(function (k) { delete store[k]; });
        if (val && typeof val === 'object') Object.keys(val).forEach(function (k) { store[k] = val[k]; });
        return;
    }
    if (val === null || val === undefined) { removePath(store, p); return; }
    var cur = store;
    for (var i = 0; i < segs.length - 1; i++) {
        if (cur[segs[i]] === null || typeof cur[segs[i]] !== 'object') cur[segs[i]] = {};
        cur = cur[segs[i]];
    }
    cur[segs[segs.length - 1]] = val;
}
function removePath(store, p) {
    var segs = String(p || '').split('/').filter(function (s) { return s !== ''; });
    if (!segs.length) { Object.keys(store).forEach(function (k) { delete store[k]; }); return; }
    var cur = store;
    for (var i = 0; i < segs.length - 1; i++) {
        if (cur === null || typeof cur !== 'object' || cur[segs[i]] === undefined) return;
        cur = cur[segs[i]];
    }
    delete cur[segs[segs.length - 1]];
}
function makeDb(store, log, failRead) {
    return {
        ref: function (p) {
            p = (p === null || p === undefined) ? '' : String(p);
            return {
                set: function (v) { log.push({ op: 'set', path: p, val: clone(v) }); setPath(store, p, clone(v)); return Promise.resolve(); },
                update: function (o) {
                    log.push({ op: 'update', path: p, val: clone(o) });
                    Object.keys(o || {}).forEach(function (k) { setPath(store, p ? (p + '/' + k) : k, clone(o[k])); });
                    return Promise.resolve();
                },
                remove: function () { log.push({ op: 'remove', path: p }); removePath(store, p); return Promise.resolve(); },
                once: function () {
                    if (failRead) return Promise.reject(new Error('permission_denied'));
                    return Promise.resolve({ val: function () { return clone(getPath(store, p)); } });
                }
            };
        }
    };
}
function memLocalStorage() {
    var m = {};
    return {
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
        setItem: function (k, v) { m[k] = String(v); },
        removeItem: function (k) { delete m[k]; }
    };
}

// ---------- Nap master-config.js vao sandbox ----------
function loadMaster(opts) {
    opts = opts || {};
    var masterStore = opts.store || {};
    var log = [];
    var customStore = {};
    var custom = { apps: 0, deleted: 0 };
    var masterDb = opts.noDb ? null : makeDb(masterStore, log, opts.failRead);
    var sessionUser = opts.sessionUser || null;

    var sandbox = {
        console: { log: function () { }, warn: function () { }, error: function () { } },
        setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
        Date: Date, Math: Math, JSON: JSON, String: String, Array: Array, Number: Number, Object: Object,
        parseInt: parseInt, parseFloat: parseFloat, isNaN: isNaN, Promise: Promise, Error: Error,
        localStorage: opts.localStorage || memLocalStorage(),
        firebase: {
            database: function () { return masterDb; },
            initializeApp: function () {
                custom.apps++;
                return {
                    database: function () { return makeDb(customStore, log); },
                    delete: function () { custom.deleted++; }
                };
            }
        }
    };
    sandbox.window = sandbox;
    sandbox.DB = {
        _origFirebaseDatabase: function () { return masterDb; },
        getCurrentUser: function () { return sessionUser; },
        login: function () { return Promise.resolve(); }
    };
    vm.createContext(sandbox);
    vm.runInContext(MC_SRC, sandbox, { filename: 'master-config.js' });
    return {
        MC: sandbox.MASTER_CONFIG,
        store: masterStore,
        customStore: customStore,
        log: log,
        custom: custom,
        sandbox: sandbox,
        setSession: function (u) { sandbox.DB.getCurrentUser = function () { return u; }; }
    };
}

function rejects(p) {
    return p.then(function (v) { return { ok: false, val: v }; },
        function (e) { return { ok: true, err: e }; });
}

console.log('TEST: TAB MASTER');
var chain = Promise.resolve();

// =====================================================================
// A. Master dang nhap vao mot POS: phai co quyen master ngay, khong can tai lai trang
// =====================================================================
group('A. Dang nhap master vao POS');
chain = chain.then(function () {
    var env = loadMaster({
        store: {
            shop_registry: {
                quan1: {
                    shopName: 'Quan 1', shopId: 'shop_quan1',
                    adminUser: 'admin', adminPass: '1234', role: 'pos_admin'
                }
            }
        }
    });
    return env.MC.login('quan1', 'admin123123', '123123').then(function (r) {
        eq('vao dung POS', r.isMasterInPos, true);
        eq('role la master_admin', r.user.role, 'master_admin');
        eq('tab Master dung duoc ngay (khong can F5)', env.MC.isMasterAdmin(), true);
    });
});

// =====================================================================
// B. POS khong luu mat khau: khong duoc vao bang mat khau doan '123'
// =====================================================================
group('B. POS thieu mat khau trong shop_registry');
chain = chain.then(function () {
    var env = loadMaster({
        store: {
            shop_registry: {
                pos2: { shopName: 'P2', shopId: 'shop_pos2', adminUser: 'admin' }
            }
        }
    });
    return rejects(env.MC.login('pos2', 'admin', '123')).then(function (r) {
        eq('mat khau "123" bi tu choi', r.ok, true);
        has('bao sai mat khau', r.err && r.err.message, 'Sai tên đăng nhập hoặc mật khẩu');
    });
});

// =====================================================================
// C. Ma POS phai hop le (chi chu thuong, so, _ va -)
// =====================================================================
group('C. Kiem tra ma POS khi tao');
chain = chain.then(function () {
    var env = loadMaster({ store: { shop_registry: { quan1: { shopId: 'shop_quan1', adminUser: 'admin', adminPass: '1234' } } } });
    return env.MC.login('quan1', 'admin123123', '123123').then(function () {
        return rejects(env.MC.createPos({ name: 'X', code: 'a.b', username: 'u', password: '1234' }));
    }).then(function (r) {
        eq('ma co dau cham bi tu choi', r.ok, true);
        var env2 = env;
        return rejects(env2.MC.createPos({ name: 'X', code: 'a1', username: 'u', password: '1234' }));
    }).then(function (r) {
        eq('ma ngan hon 3 ky tu bi tu choi', r.ok, true);
        return rejects(env.MC.createPos({ name: 'X', code: 'A B', username: 'u', password: '1234' }));
    }).then(function (r) {
        eq('ma co dau cach bi tu choi', r.ok, true);
        return env.MC.createPos({ name: 'Quan AB9', code: 'AB9', username: 'u', password: '1234' });
    }).then(function (r) {
        eq('ma hop le duoc tao', !!r, true);
        eq('luu registry bang chu thuong', !!getPath(env.store, 'shop_registry/ab9'), true);
        eq('tao du lieu shop bang chu thuong', !!getPath(env.store, 'shop_ab9/staffs/staff_admin'), true);
        eq('luu ma goc trong registry', getPath(env.store, 'shop_registry/ab9/shopCode'), 'ab9');
    });
});

// =====================================================================
// D. Firebase rieng khi tao POS: du lieu khoi tao phai ghi vao Firebase rieng
// =====================================================================
group('D. POS dung Firebase rieng');
chain = chain.then(function () {
    var env = loadMaster({ store: { shop_registry: { quan1: { shopId: 'shop_quan1', adminUser: 'admin', adminPass: '1234' } } } });
    return env.MC.login('quan1', 'admin123123', '123123').then(function () {
        return env.MC.createPos({
            name: 'POS rieng', code: 'p30', username: 'u', password: '1234',
            customFirebaseConfig: JSON.stringify({ databaseURL: 'https://abc.firebaseio.com' })
        });
    }).then(function () {
        eq('co khoi tao app Firebase rieng', env.custom.apps >= 1, true);
        eq('admin POS nam trong Firebase rieng', !!getPath(env.customStore, 'shop_p30/staffs/staff_admin'), true);
        eq('khong ghi nham vao Firebase mac dinh', getPath(env.store, 'shop_p30/staffs/staff_admin'), null);
        eq('registry van o Firebase mac dinh', !!getPath(env.store, 'shop_registry/p30'), true);
    });
});

// =====================================================================
// E. Loi doc Firebase: phai bao loi, khong duoc tra danh sach rong
// =====================================================================
group('E. Loi doc danh sach POS');
chain = chain.then(function () {
    var env = loadMaster({ store: {}, noDb: true });
    return rejects(env.MC.getPosList()).then(function (r) {
        eq('chua ket noi Firebase thi bao loi', r.ok, true);
    });
}).then(function () {
    var env = loadMaster({ store: {}, failRead: true });
    return rejects(env.MC.getPosList()).then(function (r) {
        eq('doc loi thi bao loi', r.ok, true);
        has('thong bao co ly do', r.err && r.err.message, 'Không đọc được danh sách POS');
    });
});

// =====================================================================
// F. Xoa du lieu goc: dung shopId that trong shop_registry
// =====================================================================
group('F. Xoa du lieu goc theo shopId that');
chain = chain.then(function () {
    var env = loadMaster({
        store: {
            shop_registry: { quan9: { shopId: 'shop_cu_rieng', adminUser: 'a', adminPass: '1234' } },
            shop_cu_rieng: { orders: { o1: { id: 'o1' } } },
            shop_quan9: { orders: { o2: { id: 'o2' } } }
        }
    });
    return env.MC.login('quan9', 'admin123123', '123123').then(function () {
        return env.MC.deleteShopData('pos_quan9');
    }).then(function () {
        eq('xoa dung nhanh cu', getPath(env.store, 'shop_cu_rieng'), null);
        eq('khong xoa nham nhanh tu doan', !!getPath(env.store, 'shop_quan9'), true);
    });
});

// =====================================================================
// G. Tab Master: container co san thi van phai nap danh sach POS
// =====================================================================
group('G. Mo tab Master khi container co san');
chain = chain.then(function () {
    var listCalls = 0;
    var getPosCalls = 0;
    var elements = {};
    function mkEl(id, extra) {
        var e = { id: id, innerHTML: '', value: '', style: {}, disabled: false, textContent: '' };
        e.classList = { add: function () { }, remove: function () { }, contains: function () { return false; } };
        e.remove = function () { };
        e.querySelector = function () { return null; };
        if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
        elements[id] = e;
        return e;
    }
    var view = mkEl('masterView', { querySelector: function (sel) { return sel === '.master-container' ? { id: 'masterContainer' } : null; } });
    var listEl = mkEl('masterPosList');
    mkEl('masterPosFormModal');
    mkEl('masterPosName'); mkEl('masterPosCode'); mkEl('masterPosUsername');
    mkEl('masterPosPassword'); mkEl('masterPosRole'); mkEl('masterPosConfig'); mkEl('masterFormStatus');

    var sandbox = {
        console: { log: function () { }, warn: function () { }, error: function () { } },
        setTimeout: setTimeout, clearTimeout: clearTimeout,
        Date: Date, Math: Math, JSON: JSON, String: String, Array: Array, Number: Number, Object: Object,
        parseInt: parseInt, isNaN: isNaN, Promise: Promise, Error: Error,
        document: {
            getElementById: function (id) { return elements[id] || null; },
            querySelector: function () { return null; }
        },
        escapeHtml: function (s) { return String(s === null || s === undefined ? '' : s); },
        alert: function () { },
        confirm: function () { return true; },
        showToast: function () { },
        MASTER_CONFIG: {
            isMasterAdmin: function () { return true; },
            getPosList: function () { getPosCalls++; return Promise.resolve([]); },
            getPosById: function () { return Promise.resolve(null); },
            createPos: function () { mockCalls.create.push(arguments[0]); return Promise.resolve({}); },
            updatePos: function () { mockCalls.update.push(arguments); return Promise.resolve({}); },
            deletePos: function () { return Promise.resolve({}); },
            lockPos: function () { return Promise.resolve({}); },
            unlockPos: function () { return Promise.resolve({}); },
            deleteShopData: function () { return Promise.resolve({}); }
        }
    };
    var mockCalls = { create: [], update: [] };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(MU_SRC, sandbox, { filename: 'master-user-manager.js' });

    vm.runInContext('initMasterTab();', sandbox);
    eq('nap danh sach du container co san', getPosCalls, 1);
    has('hien dang tai', listEl.innerHTML, 'Đang tải danh sách POS');

    // --- H. Luu POS: ma sai bi chan, ma dung duoc chuan hoa chu thuong ---
    elements.masterPosName.value = 'Quán 9';
    elements.masterPosCode.value = 'A.B';
    elements.masterPosUsername.value = 'admin';
    elements.masterPosPassword.value = '1234';
    elements.masterPosRole.value = 'pos_admin';
    elements.masterPosConfig.value = '';
    vm.runInContext('handleSavePos();', sandbox);
    eq('ma co dau cham khong duoc tao', mockCalls.create.length, 0);
    has('bao loi ma POS', elements.masterFormStatus.innerHTML, 'Mã POS');

    elements.masterPosCode.value = 'Quan9';
    vm.runInContext('handleSavePos();', sandbox);
    eq('ma dung duoc tao', mockCalls.create.length, 1);
    eq('ma duoc chuan hoa chu thuong', mockCalls.create[0].code, 'quan9');
    eq('o ma tren form cung duoc chuan hoa', elements.masterPosCode.value, 'quan9');

    // --- I. Sua POS: xoa cau hinh Firebase rieng phai hoi lai ---
    vm.runInContext('_masterEditingPosId = "pos_quan1"; _masterEditingHadConfig = true;', sandbox);
    var asked = '';
    sandbox.confirm = function (msg) { asked = msg; return false; };
    elements.masterPosConfig.value = '';
    vm.runInContext('handleSavePos();', sandbox);
    eq('khong luu khi nguoi dung huy', mockCalls.update.length, 0);
    has('hoi lai truoc khi bo cau hinh rieng', asked, 'bỏ cấu hình Firebase riêng');

    // --- J. Xoa POS: phai noi ro du lieu ban hang van con ---
    var deleteMsg = '';
    sandbox.confirm = function (msg) { deleteMsg = msg; return true; };
    vm.runInContext('_masterEditingPosId = null; _masterPosList = [{ id: "pos_x", code: "x", name: "POS X" }];', sandbox);
    vm.runInContext('handleDeletePos("pos_x");', sandbox);
    has('canh bao du lieu con lai', deleteMsg, 'vẫn còn trên Firebase');
    return Promise.resolve();
});

chain.then(function () {
    console.log('\n=== KET QUA TEST TAB MASTER ===');
    console.log('  PASS: ' + pass + '   FAIL: ' + fail);
    if (fail > 0) { console.log('  => CO LOI'); process.exit(1); }
    console.log('  => OK');
}, function (e) {
    console.log('  LOI KHONG MONG DOI: ' + (e && e.stack || e));
    process.exit(1);
});
