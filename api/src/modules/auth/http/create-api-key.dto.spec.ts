import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateApiKeyDto } from './create-api-key.dto';

function validate(input: Record<string, unknown>) {
  return validateSync(plainToInstance(CreateApiKeyDto, input));
}

describe('CreateApiKeyDto', () => {
  it('accepts multiple granular scopes', () => {
    const errors = validate({
      name: 'ERP Integrator',
      environment: 'test',
      scopes: ['nfse:ler', 'nfse:emitir', 'clientes:ler'],
    });
    expect(errors).toHaveLength(0);
  });

  it('accepts a single legacy scope for backward compatibility', () => {
    const errors = validate({
      name: 'Legacy Key',
      environment: 'live',
      scope: 'invoices_issue',
    });
    expect(errors).toHaveLength(0);
  });

  it('rejects an empty scopes array or unknown scope', () => {
    expect(
      validate({ name: 'Empty', environment: 'test', scopes: [] }).length,
    ).toBeGreaterThan(0);
    expect(
      validate({
        name: 'Bad',
        environment: 'test',
        scopes: ['nfse:ler', 'unknown:scope'],
      }).length,
    ).toBeGreaterThan(0);
  });
});
