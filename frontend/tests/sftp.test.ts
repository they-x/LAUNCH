import { expect, it } from 'vitest';
import { sftpLink } from '@/lib/sftp';

const access = { host: 'sftp.test', port: 2222, user: 'ada@example.test', password: 'abc', folder: 'mon-pack' };
it('builds links other programs can read', () => {
  expect(sftpLink({ ...access, winscp: false })).toBe('sftp://ada%40example.test:abc@sftp.test:2222/mon-pack/');
  expect(sftpLink({ ...access, winscp: true })).toBe('winscp-sftp://ada%40example.test:abc@sftp.test:2222/mon-pack/');
  // The browser must not rewrite it
  expect(new URL(sftpLink({ ...access, winscp: true })).href).toBe(sftpLink({ ...access, winscp: true }));
  expect(sftpLink({ ...access, folder: '', winscp: false })).toMatch(/:2222\/$/);
});
