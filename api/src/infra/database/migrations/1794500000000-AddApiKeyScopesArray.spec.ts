import { AddApiKeyScopesArray1794500000000 } from './1794500000000-AddApiKeyScopesArray';

describe('AddApiKeyScopesArray1794500000000', () => {
  it('adds scopes column, backfills legacy values in up(), and drops it in down()', async () => {
    const queries: string[] = [];
    const runner = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
      }),
    };
    const migration = new AddApiKeyScopesArray1794500000000();

    await migration.up(runner as never);
    expect(queries).toHaveLength(2);
    expect(queries[0]).toContain('ADD COLUMN IF NOT EXISTS scopes text[]');
    expect(queries[1]).toContain("WHEN 'invoices_issue' THEN ARRAY['nfse:emitir']");
    expect(queries[1]).toContain("WHEN 'invoices_view' THEN ARRAY['nfse:ler']");
    expect(queries[1]).toContain("WHEN 'invoices_read_write'");

    await migration.down(runner as never);
    expect(queries[2]).toContain('DROP COLUMN IF EXISTS scopes');
  });
});
