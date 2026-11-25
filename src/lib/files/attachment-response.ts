/** The caller has already authenticated the document, decrypted it, and recorded the access. Stream the response so a large
 * file does not hit the platform's buffered response limit. The full ciphertext tag is checked before sending any bytes. */
export function streamAttachmentBytes(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      const end = offset + 64 * 1024;
      controller.enqueue(new Uint8Array(bytes.subarray(offset, end)));
      offset = end;
    },
  });
}

export function attachmentResponse(bytes: Uint8Array, contentType: string, filename: string): Response {
  const safeName = filename.replace(/[^A-Za-z0-9_.-]/g, '-');
  return new Response(streamAttachmentBytes(bytes), {
    headers: {
      'content-type': contentType,
      'content-disposition': `${contentType === 'application/pdf' ? 'attachment' : 'inline'}; filename="${safeName}"`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'private, no-store',
    },
  });
}
