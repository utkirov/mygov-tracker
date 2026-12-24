// eslint-disable-next-line @typescript-eslint/no-require-imports
const { SERVER_DATA, serverEnv } = require('../../scripts/pack-lib.cjs') as { SERVER_DATA: string[]; serverEnv: (s: string) => string };

describe('pack for the server', () => {
  it('keeps the secrets and drops PC-only and ERP settings', () => {
    const env = '\uFEFFAPP_TOKEN=a\r\nBACKUP_KEY=b\r\nBACKUP_DIR=G:\\x\r\nINTEGRATION_KEY=c\r\nERP_URL=http://localhost:3050\r\nAPP_ALLOWED_HOSTS=tracker.example\r\n';
    expect(serverEnv(env)).toBe('APP_TOKEN=a\nBACKUP_KEY=b\nAPP_ALLOWED_HOSTS=tracker.example\n');
  });

  it('leaves locks and PID files behind', () => {
    expect(SERVER_DATA.some(name => /pid|lock|heartbeat|backups/.test(name))).toBe(false);
  });
});
