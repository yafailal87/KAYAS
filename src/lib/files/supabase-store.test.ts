import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseKeyring } from '@/lib/crypto/keyring';
import { attachmentResponse } from './attachment-response';
import { createSupabaseStore, supabaseBucket } from './supabase-store';

describe('private hosted file store', () => {
  it('rejects public buckets or a file size limit that would cut off the existing upload allowance', async () => {
    const settings = {
      public: true,
      file_size_limit: '20000000',
      allowed_mime_types: ['application/octet-stream'],
    };
    const bucket = supabaseBucket(
      { url: 'https://storage.example.test', secret: 'sb_secret_test', bucket: 'documents' },
      async (input) => {
        expect(new URL(String(input)).pathname).toBe('/storage/v1/bucket/documents');
        return Response.json(settings);
      },
    );
    await expect(bucket.verifyPrivate()).rejects.toThrow('private');
    settings.public = false;
    settings.file_size_limit = '7000000';
    await expect(bucket.verifyPrivate()).rejects.toThrow('size limit');
    settings.file_size_limit = '20000000';
    settings.allowed_mime_types = ['image/jpeg'];
    await expect(bucket.verifyPrivate()).rejects.toThrow('application/octet-stream');
    settings.allowed_mime_types = ['application/octet-stream'];
    await expect(bucket.verifyPrivate()).resolves.toBeUndefined();
  });

  it('stores ciphertext bound to the file id and fetches it through the authenticated endpoint', async () => {
    const objects = new Map<string, ArrayBuffer>();
    const secret = 'sb_secret_test_for_storage';
    const bucket = supabaseBucket(
      { url: 'https://storage.example.test', secret, bucket: 'documents' },
      async (input, options) => {
        const request = new Request(input, options);
        expect(request.headers.get('apikey')).toBe(secret);
        const path = new URL(request.url).pathname;
        if (request.method === 'POST') {
          objects.set(path, await request.arrayBuffer());
          return Response.json({});
        }
        expect(path).toContain('/object/authenticated/documents/');
        return new Response(objects.get(path.replace('/authenticated/', '/')));
      },
    );
    const keyring = parseKeyring(`test:${Buffer.alloc(32, 42).toString('base64')}`);
    const store = createSupabaseStore(bucket, keyring);
    const id = randomUUID();
    await store.put(id, Buffer.from('document'));
    expect(Buffer.from([...objects.values()][0]!).includes('document')).toBe(false);
    expect((await store.get(id)).toString()).toBe('document');
    const other = randomUUID();
    await store.putSealed(other, await store.getSealed(id));
    await expect(store.get(other)).rejects.toThrow();
  });

  it('streams a large validated PDF using protected download headers', async () => {
    const bytes = Buffer.alloc(5_000_000, 0x11);
    const response = attachmentResponse(bytes, 'application/pdf', 'BL-001.pdf');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="BL-001.pdf"');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.has('content-length')).toBe(false);
    expect(bytes.equals(Buffer.from(await response.arrayBuffer()))).toBe(true);
  });
});
