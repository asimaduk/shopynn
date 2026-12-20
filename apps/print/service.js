const path = require('path');
const fs = require('fs');
const { execFileSync, execSync } = require('child_process');
const Service = require('node-windows').Service;

const script = path.join(__dirname, 'index.js');
const daemonDir = path.join(__dirname, 'daemon');
const wrapperBase = path.join(daemonDir, 'shopynnprintservice');
const wrapperExe = `${wrapperBase}.exe`;
const wrapperConfig = `${wrapperBase}.exe.config`;
const wrapperXml = `${wrapperBase}.xml`;
const winswDir = path.join(__dirname, 'node_modules', 'node-windows', 'bin', 'winsw');

// node-windows writes the WinSW id as shopynnprintservice.exe.
const SERVICE_NAMES = ['shopynnprintservice.exe', 'shopynnprintservice'];

function sleep(ms) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function queryService(name) {
    try {
        return execSync(`sc.exe query "${name}"`, { encoding: 'utf8' });
    } catch (_) {
        return null;
    }
}

function registeredName() {
    return SERVICE_NAMES.find((name) => queryService(name)) || null;
}

function runSc(args) {
    try {
        execSync(`sc.exe ${args}`, { stdio: 'ignore' });
    } catch (_) {
        // Missing or already-stopped services are fine during a reinstall.
    }
}

function removeWrapperFiles() {
    for (const file of [wrapperExe, wrapperConfig, wrapperXml]) {
        if (fs.existsSync(file)) fs.unlinkSync(file);
    }
}

function removeExistingService() {
    const current = registeredName();
    if (current) runSc(`stop "${current}"`);
    if (fs.existsSync(wrapperExe)) {
        try {
            execFileSync(wrapperExe, ['uninstall'], { cwd: daemonDir, stdio: 'ignore' });
        } catch (_) {
            // Fall through to sc.exe delete.
        }
    }
    for (const name of SERVICE_NAMES) runSc(`delete "${name}"`);

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && registeredName()) sleep(400);
    removeWrapperFiles();
}

function writeWrapper() {
    fs.mkdirSync(daemonDir, { recursive: true });
    const svc = new Service({
        name: 'Shopynn Print Service',
        description: 'Shopynn USB thermal receipt print agent (port 3001).',
        script,
        execPath: process.execPath,
        workingDirectory: __dirname,
        env: [
            { name: 'PRINT_HOST', value: process.env.PRINT_HOST || '0.0.0.0' },
            { name: 'PRINT_PORT', value: process.env.PRINT_PORT || '3001' },
        ],
    });
    fs.writeFileSync(wrapperXml, svc._xml);
    fs.copyFileSync(path.join(winswDir, 'winsw.exe'), wrapperExe);
    fs.copyFileSync(path.join(winswDir, 'winsw.exe.config'), wrapperConfig);
}

function waitUntilRegistered() {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
        const name = registeredName();
        if (name) return name;
        sleep(400);
    }
    return null;
}

function startService(name) {
    try {
        execSync(`sc.exe start "${name}"`, { stdio: 'inherit' });
    } catch (err) {
        const status = queryService(name) || '';
        if (!/RUNNING/i.test(status)) throw err;
    }
}

try {
    if (!fs.existsSync(script)) throw new Error(`Print agent script is missing: ${script}`);
    if (!fs.existsSync(path.join(winswDir, 'winsw.exe'))) {
        throw new Error('WinSW is missing from the print service bundle.');
    }

    // Always recreate the service. A reinstall can remove the Windows service
    // and leave daemon files behind, and node-windows then skips registration.
    removeExistingService();
    writeWrapper();
    execFileSync(wrapperExe, ['install'], { cwd: daemonDir, stdio: 'inherit' });

    const name = waitUntilRegistered();
    if (!name) {
        throw new Error('Shopynn Print Service was not registered.');
    }
    startService(name);

    let status = '';
    const runningDeadline = Date.now() + 8000;
    while (Date.now() < runningDeadline) {
        status = queryService(name) || '';
        if (/RUNNING/i.test(status)) break;
        sleep(400);
    }
    if (!/RUNNING/i.test(status)) {
        throw new Error(`Shopynn Print Service is installed but not running.\n${status}`);
    }
    console.log(`Shopynn Print Service installed and started as ${name}.`);
} catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
}
