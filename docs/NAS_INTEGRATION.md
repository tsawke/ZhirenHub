# NAS Integration

Clients must never connect directly to NAS, SMB, NFS, or campus internal addresses.

## Interface

`StorageProvider` defines:

- `upload()`
- `createUploadSession()`
- `completeUpload()`
- `getDownloadUrl()`
- `delete()`
- `stat()`
- `healthCheck()`

## Prototype Providers

- `LocalStorageProvider`: writes small files to `storage/`.
- `NasGatewayProviderStub`: simulates campus intranet NAS gateway behavior without IP, account, or password.
- `CloudStorageProviderStub`: future CloudBase/object storage placeholder.

## Routing Rule

`LARGE_FILE_THRESHOLD_MB=20` controls provider selection. Files above the threshold route to the NAS gateway stub.

## Production Steps

1. Build a campus-intranet gateway service that owns NAS credentials.
2. Expose only short upload sessions and download tokens to ZhirenHub.
3. Add malware/type scanning and quota checks.
4. Store only provider name, storage key, checksum, visibility, uploader, and organization metadata in the app database.
5. Audit upload, download-token creation, delete, restore, and permission changes.
