import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function trustedFile(file, executable = false) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || /[\x00-\x1f]/.test(file)) return null;
  try {
    const real = fs.realpathSync(file);
    const stat = fs.statSync(real);
    if (!stat.isFile() || (process.getuid && ((stat.mode & 0o022) || ![0, process.getuid()].includes(stat.uid)))) return null;
    fs.accessSync(real, executable ? fs.constants.X_OK : fs.constants.R_OK);
    return real;
  } catch { return null; }
}

export function childEnvironment() {
  const names = ['HOME', 'USER', 'LANG', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME'];
  const env = Object.fromEntries(names.filter(k => process.env[k]).map(k => [k, process.env[k]]));
  env.PATH = (process.env.PATH ?? '').split(path.delimiter).filter(p => path.isAbsolute(p)).join(path.delimiter);
  return env;
}

// Keep the job occupied until close, including the grace period after cancellation.
export function runCli(command, args, { cwd, timeout, signal, maxOutput = 4 * 1024 * 1024 }) {
  // Linux tool caches can be owned by a different account. Re-execute the
  // kernel's handle to this running Node binary without trusting a cache path.
  const executable = command === process.execPath && process.platform === 'linux' && fs.existsSync('/proc/self/exe')
    ? '/proc/self/exe'
    : trustedFile(command, true);
  if (!executable || args.some(a => typeof a !== 'string' || a.includes('\0')) || !Number.isFinite(timeout) || timeout <= 0)
    throw Error('Invalid local command configuration.');
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const group = process.platform !== 'win32';
    const child = spawn(executable, args, { cwd, env: childEnvironment(), shell: false, detached: group, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', failure, escalation;
    function kill(sig) {
      if (!child.pid) return;
      try { if (group) process.kill(-child.pid, sig); else child.kill(sig); } catch { /* Already exited. */ }
    }
    function stop(reason) {
      if (failure) return;
      failure = Error(reason);
      kill('SIGTERM');
      escalation = setTimeout(() => {
        kill('SIGKILL');
        // An escaped descendant can keep inherited pipe descriptors open.
        child.stdout.destroy();
        child.stderr.destroy();
        child.unref();
        finish(null);
      }, 1500);
    }
    const cancel = () => stop('Local command cancelled.');
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => stop('Local command timed out.'), timeout);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', data => {
      if (failure) return;
      stdout += data;
      if (stdout.length > maxOutput) stop('Local command output too large.');
    });
    child.stderr.on('data', data => { stderr = (stderr + data).slice(-8000); });
    child.on('error', () => stop('Local command could not start.'));
    child.once('close', finish);
    function finish(code) {
      child.removeListener('close', finish);
      clearTimeout(timer);
      clearTimeout(escalation);
      signal?.removeEventListener('abort', cancel);
      if (failure) {
        if (group) kill('SIGKILL');
        reject(failure);
      } else resolve({ code, stdout, stderr });
    }
  });
}
