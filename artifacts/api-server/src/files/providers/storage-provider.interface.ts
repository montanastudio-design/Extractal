export interface UploadOptions {
  key: string;
  body: Buffer | string;
  contentType: string;
  metadata?: Record<string, string>;
  isPublic?: boolean;
}

export interface UploadResult {
  key: string;
  url: string;
  size: number;
  contentType: string;
}

export interface DeleteOptions {
  key: string;
}

export interface GetSignedUrlOptions {
  key: string;
  expiresIn?: number;
}

export interface StorageProvider {
  upload(options: UploadOptions): Promise<UploadResult>;
  delete(options: DeleteOptions): Promise<void>;
  getSignedUrl(options: GetSignedUrlOptions): Promise<string>;
  getPublicUrl(key: string): string;
  exists(key: string): Promise<boolean>;
}
