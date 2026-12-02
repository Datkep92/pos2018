// =====================================================================
// TEST DONG BO: MOT LUOT MOT LUC, THU LAI, KIEM TRA DONG BO, TINH TRANG.
// Nap ham THAT tu db.js - khong chep lai code cua db.js vao test.
//   processSyncQueue / _settleSyncLoop / _runSyncQueueOnce / _isDue /
//   _hasDuePending / _handleSyncError / checkSync / getSyncStatus
// Chay: NODE_OPTIONS=--jitless node --no-expose-wasm test-sync-check.js
// =====================================================================
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var src = fs.readFileSync(path.join("/private/var/mobile/Documents/wiki.qaq.apelin/Projects/Pos2018", '.', 'js.min', 'db.min.js'), 'utf8');

// Tach than ham theo dau ngoac (giong test-sync-queue.js).
function ex(n) {
    var needle = 'function ' + n + '(';
    var start = src.indexOf(needle);
    if (start < 0) throw new Error('khong tim thay ' + n);
    var i = src.indexOf('{', start), d = 0, seen = false;
    for (; i < src.length; i++) {
        var ch = src[i];
        if (ch === '{') { d++; seen = true; }
        else if (ch === '}') { d--; if (seen && d === 0) return src.slice(start, i + 1); }
    }
    throw new Error('khong dong ' + n);
}

var pass = 0, fail = 0;
function group(n) { console.log('\n=== ' + n + ' ==='); }
function eq(l, a, e) { if (a === e) { pass++; console.log('  PASS  ' + l + '  [' + JSON.stringify(a) + ']'); } else { fail++; console.log('  FAIL  ' + l + '  actual=' + JSON.stringify(a) + ' expected=' + JSON.stringify(e)); } }
function ok(l, c, x) { if (c) { pass++; console.log('  PASS  ' + l); } else { fail++; console.log('  FAIL  ' + l + (x ? '  ' + x : '')); } }

// ---------------------------------------------------------------------
// San khau: chi nhung thu ben ngoai ma db.js that su cham toi.
// ---------------------------------------------------------------------
var SAVED = [];      // saveToLocal
var DELETED = [];    // deleteFromLocal
var LOCAL = {};      // collection -> rows (loadFromLocal tra ve)
var SYNC = { mode: 'ok', calls: [], held: [], errorMessage: null };
var TIMERS = [];     // setTimeout goi tu trong db.js (khong that su het gio)

var noop = function () { };
var sandbox = {
    console: { log: noop, warn: noop, error: noop },
    setTimeout: function (fn, ms) { TIMERS.push({ fn: fn, ms: ms }); return TIMERS.length; },
    clearTimeout: noop,
    Date: Date, Math: Math, JSON: JSON, String: String, Array: Array,
    parseInt: parseInt, isNaN: isNaN, Promise: Promise,
    localStorage: {
        store: {},
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(this.store, k) ? this.store[k] : null; },
        setItem: function (k, v) { this.store[k] = String(v); },
        removeItem: function (k) { delete this.store[k]; }
    }
};
sandbox.window = sandbox;
vm.createContext(sandbox);

vm.runInContext('var syncQueue = [];\n' +
    'var _syncLoopPromise = null;\n' +
    'var _syncLoopAgain = false;\n' +
    'var _dirtyCollections = {};\n' +
    'var _syncConflicts = [];\n' +
    'var CURRENT_SHOP_ID = "shopA";\n' +
    'var isOnline = true;\n' +
    'var MASTER_COLLECTIONS = { tables: true, customers: true, menu: true, menu_categories: true,' +
    ' ingredients: true, staffs: true, cost_categories: true, info: true, bonus_fund: true, messages: true };\n',
    sandbox);

var syncQueue = vm.runInContext('syncQueue', sandbox);

function deferred() {
    var resolve;
    var p = new Promise(function (r) { resolve = r; });
    return { p: p, resolve: function (v) { resolve(v); } };
}

// saveToLocal ghi lai de kiem tra (khong cham IndexedDB)
sandbox.saveToLocal = function (col, item) {
    SAVED.push({ col: col, id: item.id, status: item.status, retryCount: item.retryCount,
        nextRetryAt: item.nextRetryAt, lastError: item.lastError });
    return Promise.resolve();
};
sandbox.deleteFromLocal = function (col, id) {
    DELETED.push({ col: col, id: id });
    return Promise.resolve();
};
sandbox.loadFromLocal = function (col) { return Promise.resolve(LOCAL[col] || []); };
sandbox.getSyncConflicts = function () { return vm.runInContext('_syncConflicts', sandbox).filter(function (c) { return !c.resolved; }); };

// Gui len Firebase: ghi lai tung loi goi, co the giu (hold) hoac lam loi (fail)
sandbox.syncToFirebase = function (item) {
    SYNC.calls.push({ kind: 'single', targetId: item.targetId, collection: item.collection, action: item.action });
    if (SYNC.mode === 'fail') return Promise.reject(new Error(SYNC.errorMessage || 'network_error'));
    if (SYNC.mode === 'hold') { var d = deferred(); SYNC.held.push(d); return d.p; }
    return Promise.resolve();
};
sandbox._batchSyncToFirebase = function (items) {
    for (var i = 0; i < items.length; i++) {
        SYNC.calls.push({ kind: 'batch', targetId: items[i].targetId, collection: items[i].collection, action: items[i].action });
    }
    if (SYNC.mode === 'fail') return Promise.reject(new Error(SYNC.errorMessage || 'network_error'));
    if (SYNC.mode === 'hold') { var d = deferred(); SYNC.held.push(d); return d.p; }
    return Promise.resolve();
};

// Nap cac ham that
vm.runInContext([
    ex('_queueBelongsToCurrentShop'),
    ex('_markDirty'),
    ex('_clearDirty'),
    ex('_isDue'),
    ex('_hasDuePending'),
    ex('processSyncQueue'),
    ex('_settleSyncLoop'),
    ex('_drainSyncQueue'),
    ex('_sortByPriority'),
    ex('_runSyncQueueOnce'),
    ex('_markItemSynced'),
    ex('_handleSyncError'),
    ex('checkSync'),
    ex('getSyncStatus')
].join('\n'), sandbox);

var processSyncQueue = vm.runInContext('processSyncQueue', sandbox);
var _isDue = vm.runInContext('_isDue', sandbox);
var _hasDuePending = vm.runInContext('_hasDuePending', sandbox);
var _handleSyncError = vm.runInContext('_handleSyncError', sandbox);
var checkSync = vm.runInContext('checkSync', sandbox);
var getSyncStatus = vm.runInContext('getSyncStatus', sandbox);

// ---------------------------------------------------------------------
// Tien ich
// ---------------------------------------------------------------------
var SHOP = 'shopA';
var seq = 0;
function mkItem(action, collection, targetId, extra) {
    seq++;
    var it = {
        id: 'q' + seq, action: action, collection: collection, targetId: targetId,
        data: { id: targetId }, status: 'pending', priority: 3, timestamp: 1000 + seq,
        shopId: SHOP
    };
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) it[k] = extra[k];
    return it;
}
function setOnline(b) { vm.runInContext('isOnline = ' + (b ? 'true' : 'false') + ';', sandbox); }
function running() { return vm.runInContext('_syncLoopPromise', sandbox) !== null; }
function reset() {
    syncQueue.length = 0;
    SAVED.length = 0;
    DELETED.length = 0;
    TIMERS.length = 0;
    SYNC.calls.length = 0;
    SYNC.held.length = 0;
    SYNC.mode = 'ok';
    SYNC.errorMessage = null;
    LOCAL = {};
    sandbox.localStorage.store = {};
    vm.runInContext('_syncLoopPromise = null; _syncLoopAgain = false; _syncDrainPasses = 0; _dirtyCollections = {};' +
        ' _syncConflicts = []; isOnline = true;', sandbox);
}
// Cho microtask chay het (timer that cua HOST, khong phai setTimeout bi stub)
function nextTurn() { return new Promise(function (r) { setTimeout(r, 0); }); }
// Nha tat ca loi goi dang bi giu, cho hang doi rong
function drain() {
    var guard = 0;
    return new Promise(function (resolve) {
        (function step() {
            if (guard++ > 50) return resolve();
            if (SYNC.held.length) { SYNC.held.shift().resolve(); return setTimeout(step, 0); }
            setTimeout(resolve, 0);
        })();
    });
}

(async function () {

    // =================================================================
    group('S1: MOT LUOT DONG BO TAI MOT THOI DIEM (processSyncQueue)');
    reset();
    syncQueue.push(mkItem('create', 'customers', 'c1'));
    SYNC.mode = 'hold';

    var p1 = processSyncQueue();
    var p2 = processSyncQueue();
    var p3 = processSyncQueue();
    ok('lan goi thu 2 tra ve CUNG promise', p1 === p2);
    ok('lan goi thu 3 cung tra ve CUNG promise', p1 === p3);
    ok('dang co luot chay (running)', running() === true);
    eq('chua kip gui truoc khi chay microtask', SYNC.calls.length, 0);

    await nextTurn();
    eq('mot muc chi duoc gui MOT lan du goi 3 lan', SYNC.calls.length, 1);
    eq('gui dung muc', SYNC.calls[0].targetId, 'c1');

    SYNC.held.shift().resolve();
    await p1;
    await nextTurn();
    eq('sau khi gui xong: hang doi rong', syncQueue.length, 0);
    eq('van chi 1 lan gui', SYNC.calls.length, 1);
    ok('muc synced duoc ghi xuong local', SAVED.length === 1 && SAVED[0].status === 'synced');
    ok('muc synced bi xoa khoi local', DELETED.length === 1);
    ok('khong con luot chay', running() === false);

    var p4 = processSyncQueue();
    ok('goi lai sau khi xong la promise KHAC (luot moi)', p4 !== p1);
    await p4;

    // =================================================================
    group('S2: MUC THEM GIUA LUOT DANG CHAY PHAI GUI O LUOT KE TIEP');
    reset();
    syncQueue.push(mkItem('create', 'customers', 'A'));
    SYNC.mode = 'hold';
    var pA = processSyncQueue();
    await nextTurn();
    eq('A dang bay, da goi gui 1 lan', SYNC.calls.length, 1);

    // Them B khi A chua xong -> _syncLoopAgain
    syncQueue.push(mkItem('create', 'customers', 'B'));
    var pB = processSyncQueue();
    ok('goi giua luot tra ve cung promise, khong mo luot moi', pB === pA);
    eq('B chua duoc gui chong len luot dang chay', SYNC.calls.length, 1);

    SYNC.mode = 'ok';
    SYNC.held.shift().resolve();       // A xong
    await pA;
    await nextTurn();
    await nextTurn();
    eq('B duoc gui ngay o luot ke tiep', SYNC.calls.length, 2);
    eq('luot 1 gui A', SYNC.calls[0].targetId, 'A');
    eq('luot 2 gui B', SYNC.calls[1].targetId, 'B');
    eq('hang doi rong sau cung', syncQueue.length, 0);
    ok('luot ke tiep da xong', running() === false);

    group('S2b: MUC CHUA TOI LUC THU LAI KHONG LAM BAT LUOT MOI');
    reset();
    syncQueue.push(mkItem('create', 'customers', 'X'));
    SYNC.mode = 'hold';
    var pX = processSyncQueue();
    await nextTurn();
    syncQueue.push(mkItem('create', 'customers', 'Y', { nextRetryAt: Date.now() + 60000 }));
    processSyncQueue();                 // bat _syncLoopAgain
    SYNC.mode = 'ok';
    SYNC.held.shift().resolve();
    await pX;
    await nextTurn();
    await nextTurn();
    eq('chi X duoc gui, Y (chua toi han) nam lai', SYNC.calls.length, 1);
    eq('Y con trong hang doi', syncQueue.length, 1);
    ok('khong co luot chay', running() === false);

    // =================================================================
    group('S3: _isDue - MUC NAO MOI DEN LUOT GUI');
    reset();
    var now = Date.now();
    ok('muc pending binh thuong: den luot', _isDue(mkItem('create', 'customers', 'a')) === true);
    ok('nextRetryAt o TUONG LAI: chua den luot',
        _isDue(mkItem('create', 'customers', 'b', { nextRetryAt: now + 5000 })) === false);
    ok('nextRetryAt da QUA: den luot',
        _isDue(mkItem('create', 'customers', 'c', { nextRetryAt: now - 1 })) === true);
    ok('status failed: khong gui',
        _isDue(mkItem('create', 'customers', 'd', { status: 'failed' })) === false);
    ok('status synced: khong gui',
        _isDue(mkItem('create', 'customers', 'e', { status: 'synced' })) === false);
    ok('muc cua shop KHAC: khong gui',
        _isDue(mkItem('create', 'customers', 'f', { shopId: 'shopB' })) === false);
    ok('muc cu khong co shopId: van gui',
        _isDue(mkItem('create', 'customers', 'g', { shopId: undefined })) === true);
    ok('null: khong gui', _isDue(null) === false);

    ok('_hasDuePending: rong -> false', _hasDuePending() === false);
    syncQueue.push(mkItem('create', 'customers', 'h', { nextRetryAt: Date.now() + 5000 }));
    ok('_hasDuePending: chi co muc cho thu lai -> false', _hasDuePending() === false);
    syncQueue.push(mkItem('create', 'customers', 'i'));
    ok('_hasDuePending: co muc den luot -> true', _hasDuePending() === true);

    // luot that: chi gui muc den luot
    reset();
    syncQueue.push(mkItem('create', 'customers', 'due1'));
    syncQueue.push(mkItem('create', 'customers', 'later', { nextRetryAt: Date.now() + 60000 }));
    syncQueue.push(mkItem('update', 'tables', 'othershop', { shopId: 'shopB' }));
    syncQueue.push(mkItem('create', 'tables', 'syncedone', { status: 'synced' }));
    await processSyncQueue();
    await nextTurn();
    eq('chi 1 muc den luot duoc gui', SYNC.calls.length, 1);
    eq('dung muc due1', SYNC.calls[0].targetId, 'due1');
    eq('3 muc khong den luot van nam trong hang doi', syncQueue.length, 3);

    // =================================================================
    group('S4: _handleSyncError - RESOLVE NHANH, GIAn CACH, DEM LAN THU');
    reset();
    var it1 = mkItem('create', 'customers', 'err1');
    var t0 = Date.now();
    await _handleSyncError(it1, new Error('mat mang'));
    var dt = Date.now() - t0;
    ok('resolve ngay, khong cho het thoi gian gian cach (' + dt + 'ms < 500ms)', dt < 500);
    eq('retryCount 0 -> 1', it1.retryCount, 1);
    eq('van o trang thai pending', it1.status, 'pending');
    eq('ghi lai lastError', it1.lastError, 'mat mang');
    var delay1 = it1.nextRetryAt - Date.now();
    ok('co moc thu lai o tuong lai (~2000ms, thuc te ' + delay1 + 'ms)',
        delay1 > 1500 && delay1 <= 2000);
    ok('muc vua loi KHONG duoc gui ngay (_isDue = false)', _isDue(it1) === false);
    ok('da ghi xuong local', SAVED.length === 1 && SAVED[0].id === it1.id &&
        SAVED[0].retryCount === 1 && SAVED[0].nextRetryAt === it1.nextRetryAt);
    eq('hen gio thu lai bang setTimeout', TIMERS.length, 1);
    eq('thoi gian hen = 2000ms', TIMERS[0].ms, 2000);

    // gian cach tang gap doi
    var it2 = mkItem('create', 'customers', 'err2', { retryCount: 2 });
    await _handleSyncError(it2, { message: 'loi 2' });
    var delay2 = it2.nextRetryAt - Date.now();
    ok('lan thu 3: gian cach ~8000ms (thuc te ' + delay2 + 'ms)', delay2 > 7500 && delay2 <= 8000);
    eq('loi khong co .message van ghi duoc', it2.lastError, 'loi 2');
    var it3 = mkItem('create', 'customers', 'err3');
    await _handleSyncError(it3, 'chuoi loi');
    eq('err la chuoi: lastError = String(err)', it3.lastError, 'chuoi loi');

    // retryCount 4 -> 5: danh dau failed
    reset();
    var it4 = mkItem('create', 'customers', 'err4', { retryCount: 4 });
    await _handleSyncError(it4, new Error('lan cuoi'));
    eq('retryCount 4 -> 5', it4.retryCount, 5);
    eq('het luot thu: status = failed', it4.status, 'failed');
    eq('failed thi khong hen gio nua', it4.nextRetryAt, null);
    eq('giu lastError', it4.lastError, 'lan cuoi');
    eq('khong hen gio thu lai', TIMERS.length, 0);
    ok('muc failed khong den luot gui', _isDue(it4) === false);
    ok('van ghi xuong local (de hien thi)', SAVED.length === 1 && SAVED[0].status === 'failed');

    // loi khi gui trong luot that: chuoi KHONG bi treo
    reset();
    syncQueue.push(mkItem('create', 'customers', 'failme'));
    SYNC.mode = 'fail';
    SYNC.errorMessage = 'permission_denied';
    var t1 = Date.now();
    await processSyncQueue();
    var dt2 = Date.now() - t1;
    ok('luot dong bo resolve du gui loi (' + dt2 + 'ms)', dt2 < 500);
    var failItem = syncQueue[0];
    eq('muc loi van o trang thai pending', failItem.status, 'pending');
    eq('retryCount = 1', failItem.retryCount, 1);
    eq('lastError = thong diep Firebase', failItem.lastError, 'permission_denied');
    ok('hen gio de thu lai', TIMERS.length === 1);
    ok('khong tu gui lai ngay', running() === false);

    // timer het gio -> gui lai duoc (va chi khi da toi han)
    var fires = TIMERS[0];
    fires.fn();                       // chua toi han: khong gui
    await nextTurn();
    await nextTurn();
    eq('chua toi han: khong gui lai', SYNC.calls.length, 1);
    failItem.nextRetryAt = Date.now() - 1;
    SYNC.mode = 'ok';
    fires.fn();                       // toi han: gui lai
    await nextTurn();
    await nextTurn();
    eq('toi han: gui lai duoc', SYNC.calls.length, 2);
    eq('gui xong thi ra khoi hang doi', syncQueue.length, 0);

    // =================================================================
    group('S5: checkSync - KET LUAN ok / pendingOnly / diverged / partial');
    var KEYS = {};
    sandbox._getFirebaseKeys = function (col) {
        if (KEYS.mode === 'reject') return Promise.reject(new Error('permission_denied'));
        if (KEYS.byCol && KEYS.byCol[col] === 'reject') return Promise.reject(new Error('permission_denied'));
        return Promise.resolve(KEYS.byCol && KEYS.byCol[col] ? KEYS.byCol[col] : {});
    };

    // ok
    reset();
    KEYS = { byCol: { customers: { c1: true, c2: true } } };
    LOCAL.customers = [{ id: 'c1' }, { id: 'c2' }];
    var r1 = await checkSync({ collections: ['customers'] });
    eq('may va server giong nhau: ket luan ok', r1.conclusion, 'ok');
    eq('status cua bang customers', r1.collections.customers.status, 'ok');
    eq('localCount', r1.collections.customers.localCount, 2);
    eq('serverCount', r1.collections.customers.serverCount, 2);
    eq('missingOnServer rong', r1.collections.customers.missingOnServer.length, 0);
    eq('missingLocal rong', r1.collections.customers.missingLocal.length, 0);
    eq('shopId trong bao cao', r1.shopId, 'shopA');
    eq('checkedAt la so', typeof r1.checkedAt, 'number');

    // pendingOnly: co tren may, chua len server, dang cho gui
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    LOCAL.customers = [{ id: 'c1' }, { id: 'c3' }];
    syncQueue.push(mkItem('create', 'customers', 'c3'));
    var r2 = await checkSync({ collections: ['customers'] });
    eq('muc dang cho gui: ket luan pendingOnly', r2.conclusion, 'pendingOnly');
    eq('status cua bang customers', r2.collections.customers.status, 'pendingOnly');
    eq('ghi ten muc dang cho', r2.collections.customers.pending[0], 'c3');
    eq('khong coi la mat dong bo', r2.collections.customers.missingOnServer.length, 0);

    // pendingOnly: lenh xoa dang cho, server con -> chua phai may thieu
    reset();
    KEYS = { byCol: { customers: { c1: true, c4: true } } };
    LOCAL.customers = [{ id: 'c1' }];
    syncQueue.push(mkItem('remove', 'customers', 'c4'));
    var r3 = await checkSync({ collections: ['customers'] });
    eq('dang cho xoa: pendingOnly', r3.conclusion, 'pendingOnly');
    eq('khong coi la may thieu ban ghi', r3.collections.customers.missingLocal.length, 0);

    // diverged do missingOnServer
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    LOCAL.customers = [{ id: 'c1' }, { id: 'c5' }];
    var r4 = await checkSync({ collections: ['customers'] });
    eq('co tren may, khong tren server, khong trong hang doi: diverged',
        r4.conclusion, 'diverged');
    eq('status cua bang', r4.collections.customers.status, 'diverged');
    eq('ghi ten ban ghi thieu tren server', r4.collections.customers.missingOnServer[0], 'c5');

    // diverged do missingLocal
    reset();
    KEYS = { byCol: { customers: { c1: true, c6: true } } };
    LOCAL.customers = [{ id: 'c1' }];
    var r5 = await checkSync({ collections: ['customers'] });
    eq('server co, may khong co: diverged', r5.conclusion, 'diverged');
    eq('ghi ten ban ghi may thieu', r5.collections.customers.missingLocal[0], 'c6');

    // diverged do muc da thu 5 lan van loi
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    LOCAL.customers = [{ id: 'c1' }, { id: 'c7' }];
    syncQueue.push(mkItem('create', 'customers', 'c7', { status: 'failed', retryCount: 5 }));
    var r6 = await checkSync({ collections: ['customers'] });
    eq('muc da het luot thu lai: diverged', r6.conclusion, 'diverged');
    eq('ghi ten muc failed', r6.collections.customers.failed[0], 'c7');

    // muc cua shop khac khong duoc tinh
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    LOCAL.customers = [{ id: 'c1' }, { id: 'c8' }];
    syncQueue.push(mkItem('create', 'customers', 'c8', { shopId: 'shopB' }));
    var r7 = await checkSync({ collections: ['customers'] });
    eq('muc cua shop khac khong duoc coi la dang cho', r7.collections.customers.pending.length, 0);
    eq('nen van la diverged', r7.conclusion, 'diverged');

    // _getFirebaseKeys reject -> unreadable / partial
    reset();
    KEYS = { byCol: { customers: { c1: true }, tables: 'reject' } };
    LOCAL.customers = [{ id: 'c1' }];
    LOCAL.tables = [];
    var r8 = await checkSync({ collections: ['customers', 'tables'] });
    eq('khong doc duoc mot bang: ket luan partial', r8.conclusion, 'partial');
    eq('status bang khong doc duoc', r8.collections.tables.status, 'unreadable');
    eq('ghi ly do', r8.collections.tables.error, 'permission_denied');
    eq('bang doc duoc van ok', r8.collections.customers.status, 'ok');

    // diverged thang partial
    reset();
    KEYS = { byCol: { customers: {}, tables: 'reject' } };
    LOCAL.customers = [{ id: 'c9' }];
    LOCAL.tables = [];
    var r9 = await checkSync({ collections: ['customers', 'tables'] });
    eq('vua lech vua khong doc duoc: uu tien diverged', r9.conclusion, 'diverged');

    // loadFromLocal loi -> coi nhu may rong, khong lam reject ca bao cao
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    sandbox.loadFromLocal = function () { return Promise.reject(new Error('IndexedDB hong')); };
    var r10 = await checkSync({ collections: ['customers'] });
    ok('loadFromLocal loi khong lam hong bao cao', !!r10 && !!r10.collections.customers);
    // tra stub ve nhu cu, khong de cac nhom test sau doc may rong
    sandbox.loadFromLocal = function (col) { return Promise.resolve(LOCAL[col] || []); };
    eq('may rong, server co -> diverged', r10.conclusion, 'diverged');

    // offline: reject
    reset();
    setOnline(false);
    var offlineErr = null;
    await checkSync().then(function () { offlineErr = 'KHONG reject'; }, function (e) { offlineErr = e; });
    ok('offline: reject voi loi Offline', offlineErr && offlineErr.message === 'Offline',
        String(offlineErr && offlineErr.message));
    setOnline(true);

    // mac dinh: kiem tra toan bo bang chinh
    reset();
    KEYS = { byCol: {} };
    var rAll = await checkSync();
    eq('mac dinh kiem tra du 10 bang chinh',
        Object.keys(rAll.collections).length, 10);
    eq('tat ca rong: ok', rAll.conclusion, 'ok');

    // =================================================================
    group('S6: getSyncStatus - DEM MUC CHO GUI / LOI');
    reset();
    var m1 = mkItem('create', 'customers', 's1', { timestamp: 1000 });
    var m2 = mkItem('update', 'customers', 's2', { timestamp: 500 });
    var m3 = mkItem('create', 'customers', 's3', { timestamp: 300, status: 'failed', retryCount: 5, lastError: 'loi mang' });
    var m4 = mkItem('create', 'tables', 's4', { timestamp: 2000, shopId: 'shopB' });
    var m5 = mkItem('create', 'tables', 's5', { timestamp: 200, status: 'synced' });
    syncQueue.push(m1, m2, m3, m4, m5);
    sandbox.localStorage.store = {};
    vm.runInContext('_dirtyCollections = {}; _markDirty("customers"); _markDirty("tables");', sandbox);

    var st = getSyncStatus();
    eq('tong muc pending (chi shop dang mo)', st.totalPending, 2);
    eq('tong muc failed', st.totalFailed, 1);
    eq('pending cua bang customers', st.byCollection.customers.pending, 2);
    eq('failed cua bang customers', st.byCollection.customers.failed, 1);
    eq('muc cua shop khac khong duoc dem', st.byCollection.tables === undefined, true);
    eq('muc da synced khong duoc dem', st.totalPending + st.totalFailed, 3);
    eq('moc cu nhat cua muc con cho', st.oldestPendingAt, 500);
    eq('shopId', st.shopId, 'shopA');
    eq('isOnline', st.isOnline, true);
    eq('running = false khi khong chay', st.running, false);
    eq('dirtyCollections lay tu _dirtyCollections', st.dirtyCollections.length, 2);
    ok('co customers trong dirty', st.dirtyCollections.indexOf('customers') >= 0);
    eq('khong co xung dot chua xu ly', st.unresolvedConflicts, 0);
    ok('lastError ghi lai muc loi', st.lastError && st.lastError.targetId === 's3' &&
        st.lastError.message === 'loi mang' && st.lastError.collection === 'customers' &&
        st.lastError.at === 300, JSON.stringify(st.lastError));

    // running = true khi co luot dang chay
    reset();
    syncQueue.push(mkItem('create', 'customers', 'run1'));
    SYNC.mode = 'hold';
    var pRun = processSyncQueue();
    await nextTurn();
    eq('dang chay: running = true', getSyncStatus().running, true);
    SYNC.mode = 'ok';
    SYNC.held.shift().resolve();
    await pRun;
    await nextTurn();
    eq('chay xong: running = false', getSyncStatus().running, false);

    // pending + failed = 0
    reset();
    var st0 = getSyncStatus();
    eq('hang doi rong: 0 pending', st0.totalPending, 0);
    eq('hang doi rong: 0 failed', st0.totalFailed, 0);
    eq('hang doi rong: oldestPendingAt = null', st0.oldestPendingAt, null);
    eq('hang doi rong: lastError = null', st0.lastError, null);

    // =================================================================
    group('S7: BANG DAC BIET (info) VA THAY DOI O BANG KHONG SO KEY');
    // info: may chi co mot dong id 'shop_config', Firebase la object phang
    // {name, lockPassword...} -> khong duoc bao lech (truoc day bao lech 100%).
    reset();
    KEYS = { byCol: { info: { name: true, lockPassword: true, telegramBotToken: true } } };
    LOCAL.info = [{ id: 'shop_config', name: 'Quan A' }];
    var i1 = await checkSync({ collections: ['info'] });
    eq('info hai ben deu co: ket luan ok', i1.conclusion, 'ok');
    eq('info: danh dau bang dac biet', i1.collections.info.special, true);
    eq('info: khong bao may thieu', i1.collections.info.counts.missingLocal, 0);
    eq('info: khong bao chua len Firebase', i1.collections.info.counts.missingOnServer, 0);
    eq('info: localCount', i1.collections.info.localCount, 1);
    eq('info: serverCount', i1.collections.info.serverCount, 3);

    // info: may chua tai ve
    reset();
    KEYS = { byCol: { info: { name: true } } };
    var i2 = await checkSync({ collections: ['info'] });
    eq('info: Firebase co, may chua co -> lech', i2.conclusion, 'diverged');

    // info: may co, Firebase trong
    reset();
    KEYS = {};
    LOCAL.info = [{ id: 'shop_config' }];
    var i3 = await checkSync({ collections: ['info'] });
    eq('info: may co, Firebase trong -> lech', i3.conclusion, 'diverged');
    eq('info: serverCount 0', i3.collections.info.serverCount, 0);

    // info ca hai ben trong: khong bao lech
    reset();
    KEYS = {};
    var i4 = await checkSync({ collections: ['info'] });
    eq('info: ca hai trong -> ok', i4.conclusion, 'ok');

    // Con don hang chua gui o bang NGOAI danh sach so key (transactions)
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    LOCAL.customers = [{ id: 'c1' }];
    syncQueue.push(mkItem('create', 'transactions', 't1'));
    var o1 = await checkSync({ collections: ['customers'] });
    eq('con don chua gui: ket luan KHONG duoc la ok', o1.conclusion, 'pendingOnly');
    eq('bang duoc so van ok', o1.collections.customers.status, 'ok');
    eq('dem thay doi o bang khac', o1.otherPending, 1);

    // Thay doi o bang khac da het luot thu lai -> lech
    reset();
    KEYS = { byCol: { customers: { c1: true } } };
    LOCAL.customers = [{ id: 'c1' }];
    syncQueue.push(mkItem('create', 'transactions', 't2', { status: 'failed' }));
    var o2 = await checkSync({ collections: ['customers'] });
    eq('thay doi that bai o bang khac: lech', o2.conclusion, 'diverged');
    eq('dem muc that bai o bang khac', o2.otherFailed, 1);

    // So dem la so THAT, danh sach chi cat 20
    reset();
    var many = {};
    for (var mi = 0; mi < 25; mi++) many['extra' + mi] = true;
    KEYS = { byCol: { customers: many } };
    LOCAL.customers = [];
    var o3 = await checkSync({ collections: ['customers'] });
    eq('may thieu 25 ban ghi -> lech', o3.conclusion, 'diverged');
    eq('dem that la 25', o3.collections.customers.counts.missingLocal, 25);
    eq('danh sach chi giu 20', o3.collections.customers.missingLocal.length, 20);

    // counts luon co tren bang so key binh thuong
    reset();
    KEYS = { byCol: { customers: { c1: true, c2: true } } };
    LOCAL.customers = [{ id: 'c1' }, { id: 'c2' }];
    var o4 = await checkSync({ collections: ['customers'] });
    eq('counts.missingOnServer = 0', o4.collections.customers.counts.missingOnServer, 0);
    eq('counts.pending = 0', o4.collections.customers.counts.pending, 0);

    // =================================================================
    console.log('\n=========================================');
    console.log('  TONG: ' + (pass + fail) + ' assertions');
    console.log('  PASS: ' + pass);
    console.log('  FAIL: ' + fail);
    console.log('=========================================');
    process.exit(fail === 0 ? 0 : 1);

})().catch(function (e) {
    console.log('\n  FAIL  harness: ' + (e && e.stack ? e.stack : e));
    fail++;
    console.log('\n=========================================');
    console.log('  TONG: ' + (pass + fail) + ' assertions');
    console.log('  PASS: ' + pass);
    console.log('  FAIL: ' + fail);
    console.log('=========================================');
    process.exit(1);
});
