// Native HTTPS startup configuration; also read by the standalone launcher and doctor.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// URL formatting must also work while doctor is reporting a broken installation.
export function tlsConfigured() {
  return !!(process.env.SP_TLS_CERT?.trim() && process.env.SP_TLS_KEY?.trim());
}

export function tlsConfigIssue() {
  const { SP_TLS_CERT: cert, SP_TLS_KEY: key } = process.env;
  if (cert === undefined && key === undefined) return null;
  // tested trimmed: a path with a trailing newline is still a path (tlsPaths trims it); only content is refused
  if ([cert, key].some((v) => v && /-----BEGIN|[\r\n]/i.test(v.trim()))) {
    return 'SP_TLS_CERT 和 SP_TLS_KEY 应填写 PEM 文件的路径，不要填写证书或私钥内容。'; // i18n-ignore: the operator's console (launcher / doctor / boot), not UI
  }
  if (!tlsConfigured()) return '请同时设置 SP_TLS_CERT 和 SP_TLS_KEY，或同时取消设置以使用 HTTP。'; // i18n-ignore: the operator's console, not UI
  return null;
}

export class TlsConfigError extends Error {}

/** Strict startup only: never fall back to HTTP on a TLS configuration error. */
export function tlsPaths() {
  const issue = tlsConfigIssue();
  if (issue) throw new TlsConfigError(issue);
  if (!tlsConfigured()) return null;
  return {
    cert: path.resolve(ROOT, process.env.SP_TLS_CERT.trim()),
    key: path.resolve(ROOT, process.env.SP_TLS_KEY.trim()),
  };
}
