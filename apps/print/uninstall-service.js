const path = require('path');
const fs = require('fs');
const { execFileSync, execSync } = require('child_process');

const daemonDir = path.join(__dirname, 'daemon');
const wrapperExe = path.join(daemonDir, 'shopynnprintservice.exe');
const SERVICE_NAMES = ['shopynnprintservice.exe', 'shopynnprintservice'];

function registeredName() {
    for (const name of SERVICE_NAMES) {
        try {
            execSync(`sc.exe query "${name}"`, { stdio: 'ignore' });
            return name;
        } catch (_) {
            // Try the other service name.
        }
    }
    return null;
}

function runSc(args) {
    try {
        execSync(`sc.exe ${args}`, { stdio: 'ignore' });
    } catch (_) {
        // Already removed.
    }
}

const current = registeredName();
if (current) runSc(`stop "${current}"`);
if (fs.existsSync(wrapperExe)) {
    try {
        execFileSync(wrapperExe, ['uninstall'], { cwd: daemonDir, stdio: 'ignore' });
    } catch (err) {
        console.error('WinSW uninstall failed:', err.message || err);
    }
}
for (const name of SERVICE_NAMES) runSc(`delete "${name}"`);

for (const file of ['shopynnprintservice.exe', 'shopynnprintservice.exe.config', 'shopynnprintservice.xml']) {
    const target = path.join(daemonDir, file);
    if (fs.existsSync(target)) fs.unlinkSync(target);
}

if (registeredName()) {
    console.error('Shopynn Print Service is still registered.');
    process.exit(1);
}
console.log('Shopynn Print Service uninstalled.');
