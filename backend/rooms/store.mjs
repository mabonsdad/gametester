// Storage for online rooms: JSON objects with a version tag (ETag) and
// conditional writes, so two players acting at once cannot overwrite each
// other's move (the loser re-reads and tries again).
//
// Same key layout and data as the Python backend (backend/store.py):
// * FileStore: files under GAMETESTER_DATA (default ./data) - local development;
// * S3Store:   the private data bucket (GAMETESTER_S3_BUCKET, GAMETESTER_S3_PREFIX) - AWS Lambda.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class ConflictError extends Error {
  constructor(message = 'Changed by someone else: try again') { super(message); this.name = 'ConflictError'; }
}

const etagOf = (buf) => createHash('sha1').update(buf).digest('hex');
const badKey = (key) => !key || key.split('/').some((p) => p === '..' || p === '');

export class FileStore {
  constructor(root) {
    this.root = path.resolve(root);
    this.locks = new Map(); // key -> promise: one write at a time per key in this process
  }

  file(key) {
    if (badKey(key)) throw new Error(`Bad key ${key}`);
    return path.join(this.root, ...key.split('/'));
  }

  async get(key) {
    try {
      const body = await readFile(this.file(key));
      return { body, etag: etagOf(body) };
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  // ifMatch: only if the object still has this etag; ifNoneMatch '*': only if it does not exist.
  async put(key, body, { ifMatch, ifNoneMatch } = {}) {
    const prev = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise((r) => { release = r; });
    const mine = prev.then(() => gate);
    this.locks.set(key, mine);
    await prev;
    try {
      const cur = await this.get(key);
      if (ifNoneMatch === '*' && cur) throw new ConflictError('Already exists');
      if (ifMatch && (!cur || cur.etag !== ifMatch)) throw new ConflictError();
      const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
      const f = this.file(key);
      await mkdir(path.dirname(f), { recursive: true });
      const tmp = `${f}.${randomUUID()}.tmp`;
      await writeFile(tmp, buf);
      await rename(tmp, f);
      return etagOf(buf);
    } finally {
      release();
      if (this.locks.get(key) === mine) this.locks.delete(key);
    }
  }
}

export class S3Store {
  constructor(bucket, prefix = '') {
    this.bucket = bucket;
    this.prefix = prefix.replace(/^\/+|\/+$/g, '') ? `${prefix.replace(/^\/+|\/+$/g, '')}/` : '';
    this.client = null;
  }

  async s3() {
    if (!this.client) {
      const sdk = await import('@aws-sdk/client-s3'); // in the Node.js Lambda runtime
      this.sdk = sdk;
      this.client = new sdk.S3Client({});
    }
    return this.client;
  }

  key(key) {
    if (badKey(key)) throw new Error(`Bad key ${key}`);
    return this.prefix + key;
  }

  async get(key) {
    const c = await this.s3();
    try {
      const r = await c.send(new this.sdk.GetObjectCommand({ Bucket: this.bucket, Key: this.key(key) }));
      const body = Buffer.from(await r.Body.transformToByteArray());
      return { body, etag: r.ETag };
    } catch (e) {
      if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null;
      throw e;
    }
  }

  async put(key, body, { ifMatch, ifNoneMatch } = {}) {
    const c = await this.s3();
    try {
      const r = await c.send(new this.sdk.PutObjectCommand({
        Bucket: this.bucket, Key: this.key(key), Body: body, ContentType: 'application/json',
        ...(ifMatch ? { IfMatch: ifMatch } : {}), ...(ifNoneMatch ? { IfNoneMatch: ifNoneMatch } : {}),
      }));
      return r.ETag;
    } catch (e) {
      const code = e.$metadata?.httpStatusCode;
      if (code === 412 || code === 409 || e.name === 'PreconditionFailed' || e.name === 'ConditionalRequestConflict') throw new ConflictError();
      throw e;
    }
  }
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export function storeFromEnv(env = process.env) {
  if (env.GAMETESTER_S3_BUCKET) return new S3Store(env.GAMETESTER_S3_BUCKET, env.GAMETESTER_S3_PREFIX || '');
  return new FileStore(env.GAMETESTER_DATA || path.join(ROOT, 'data'));
}

// JSON helpers.
export async function getJSON(store, key) {
  const r = await store.get(key);
  return r ? { value: JSON.parse(r.body.toString('utf8')), etag: r.etag } : null;
}
export const putJSON = (store, key, value, cond) => store.put(key, Buffer.from(JSON.stringify(value)), cond);
