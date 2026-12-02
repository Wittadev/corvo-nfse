import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddApiKeyScopesArray1794500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE api_keys
      ADD COLUMN IF NOT EXISTS scopes text[] NOT NULL DEFAULT ARRAY[]::text[]
    `);

    await queryRunner.query(`
      UPDATE api_keys
      SET scopes = CASE scope
        WHEN 'invoices_issue' THEN ARRAY['nfse:emitir']::text[]
        WHEN 'invoices_view' THEN ARRAY['nfse:ler']::text[]
        WHEN 'invoices_read_write' THEN ARRAY[
          'nfse:ler',
          'nfse:emitir',
          'nfse:cancelar',
          'clientes:ler',
          'clientes:escrever'
        ]::text[]
        WHEN 'full_access' THEN ARRAY['full_access']::text[]
        ELSE ARRAY[scope]::text[]
      END
      WHERE array_length(scopes, 1) IS NULL OR array_length(scopes, 1) = 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE api_keys
      DROP COLUMN IF EXISTS scopes
    `);
  }
}
