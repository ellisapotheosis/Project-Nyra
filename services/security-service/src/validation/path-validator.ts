/**
 * Path Traversal Protection
 * Lexical containment only; filesystem operations must separately enforce
 * realpath/symlink and race-safe access boundaries.
 */

import { resolve, normalize, relative, sep, isAbsolute } from 'path';
import { createLogger } from '../utils/logger';

const logger = createLogger('PathValidator');

function isWithin(base: string, path: string): boolean {
  const rel = relative(base, path);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export class PathValidator {
  private allowedBasePaths: Set<string> = new Set();
  private blockedPatterns: RegExp[] = [
    /\.\./, // Parent directory
    /~\//, // Home directory
    /^\/etc/i, // System config
    /^\/proc/i, // Process info
    /^\/sys/i, // System info
    /^\/dev/i, // Devices
    /^\/var\/log/i, // System logs
    /^\/root/i, // Root home
    /\0/, // Null bytes
    /%00/, // URL-encoded null
    /%2e%2e/i, // URL-encoded ..
    /\.\.\\/, // Windows-style parent
    /\.\.\//, // Unix-style parent
  ];

  constructor(allowedPaths: string[] = []) {
    allowedPaths.forEach((path) => this.addAllowedPath(path));
  }

  addAllowedPath(basePath: string): void {
    const normalized = resolve(basePath);
    this.allowedBasePaths.add(normalized);
    logger.info('Added allowed base path', { path: normalized });
  }

  removeAllowedPath(basePath: string): void {
    const normalized = resolve(basePath);
    this.allowedBasePaths.delete(normalized);
    logger.info('Removed allowed base path', { path: normalized });
  }

  validatePath(inputPath: string, basePath?: string): { valid: boolean; reason?: string; safePath?: string } {
    // Check for null bytes and malicious patterns
    for (const pattern of this.blockedPatterns) {
      if (pattern.test(inputPath)) {
        logger.warn('Path contains blocked pattern', { pattern: pattern.source });
        return {
          valid: false,
          reason: `Path contains blocked pattern: ${pattern.source}`,
        };
      }
    }

    // Normalize the path
    const normalized = normalize(inputPath);

    // An explicit base is trusted configuration, not a caller-controlled override.
    if (basePath) {
      const resolvedBase = resolve(basePath);
      if (this.allowedBasePaths.size > 0 &&
          !Array.from(this.allowedBasePaths).some((allowedPath) => isWithin(allowedPath, resolvedBase))) {
        return { valid: false, reason: 'Base path not in allowed directories' };
      }
      const resolvedPath = resolve(resolvedBase, normalized);
      if (!isWithin(resolvedBase, resolvedPath)) {
        logger.warn('Path traversal attempt detected');
        return { valid: false, reason: 'Path traversal attempt detected' };
      }
      return { valid: true, safePath: resolvedPath };
    }

    // Fail closed when no trusted base or configured allowlist exists.
    if (this.allowedBasePaths.size === 0) {
      return { valid: false, reason: 'No trusted base path configured' };
    }

    const resolvedPath = resolve(normalized);
    const isAllowed = Array.from(this.allowedBasePaths).some((allowedPath) => isWithin(allowedPath, resolvedPath));
    if (!isAllowed) {
      logger.warn('Path not in allowed paths');
      return { valid: false, reason: 'Path not in allowed directories' };
    }
    return { valid: true, safePath: resolvedPath };
  }

  sanitizePath(inputPath: string): string {
    // Formatting helper only; never use sanitization as authorization.
    return normalize(inputPath)
      .replace(/\0/g, '')
      .replace(/%00/g, '')
      .replace(/\.\./g, '');
  }

  isAbsolutePath(path: string): boolean {
    return isAbsolute(path);
  }

  joinSafe(basePath: string, ...segments: string[]): { valid: boolean; path?: string; reason?: string } {
    try {
      const joined = segments.join(sep);
      const validation = this.validatePath(joined, basePath);

      if (!validation.valid) {
        return validation;
      }

      return {
        valid: true,
        path: validation.safePath,
      };
    } catch {
      logger.error('Error joining paths');
      return {
        valid: false,
        reason: 'Error joining paths',
      };
    }
  }
}
