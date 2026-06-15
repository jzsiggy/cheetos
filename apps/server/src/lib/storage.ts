import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env";

// Adapter over the object store. The rest of the app depends on this
// interface, not on the concrete S3 client, so the backend (local MinIO vs.
// real AWS S3) is swappable without touching call sites.
export interface Storage {
  // Presigned PUT URL the browser uses to upload bytes directly to the store.
  createPresignedUploadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  // True once an object actually exists at the given key.
  objectExists(key: string): Promise<boolean>;
  // Presigned GET URL for reading an object back (used by later slices).
  createPresignedDownloadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  // Read an object's full contents (used by the processing worker).
  getBytes(key: string): Promise<Buffer>;
}

const PRESIGN_TTL_SECONDS = 60 * 5;

class S3Storage implements Storage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private ensured: Promise<void> | null = null;

  constructor() {
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
      // MinIO serves buckets as a path (host/bucket/key) rather than as a
      // virtual host (bucket.host/key), so path-style addressing is required.
      forcePathStyle: true,
    });
  }

  // Lazily create the bucket the first time the store is used, so a fresh
  // local MinIO doesn't need a manual provisioning step.
  private ensureBucket(): Promise<void> {
    if (!this.ensured) {
      this.ensured = (async () => {
        try {
          await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
        } catch {
          try {
            await this.client.send(
              new CreateBucketCommand({ Bucket: this.bucket }),
            );
          } catch (err: unknown) {
            // Tolerate a concurrent creation racing us to it.
            const name = (err as { name?: string })?.name;
            if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") {
              this.ensured = null;
              throw err;
            }
          }
        }
      })();
    }
    return this.ensured;
  }

  async createPresignedUploadUrl(
    key: string,
    expiresInSeconds = PRESIGN_TTL_SECONDS,
  ): Promise<string> {
    await this.ensureBucket();
    // Deliberately do not sign Content-Type so the browser can send whatever
    // header it likes without breaking the signature.
    const command = new PutObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async createPresignedDownloadUrl(
    key: string,
    expiresInSeconds = PRESIGN_TTL_SECONDS,
  ): Promise<string> {
    await this.ensureBucket();
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async getBytes(key: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!res.Body) {
      throw new Error(`Object ${key} has no body`);
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async objectExists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return true;
    } catch {
      return false;
    }
  }
}

export const storage: Storage = new S3Storage();
