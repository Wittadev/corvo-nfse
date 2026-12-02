import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuthContext } from '@/modules/auth/auth-context';
import { executionEnvironment } from '@/modules/auth/execution-environment.guard';
import type { InvoiceService } from '@/modules/invoice/application/invoice.service';
import {
  CANCELLATION_DESCRIPTION_MAX,
  CANCELLATION_DESCRIPTION_MIN,
} from '@/modules/invoice/domain/cancellation-reason';
import { NfseCancelInput } from '../dto/tool-input.dto';
import { TYPE_PROPERTY } from './nfe.tools';
import { invalidInput } from './tool-input-errors';
import {
  CONFIRMATION_TOKEN_PROPERTY,
  CONFIRM_PROPERTY,
  DRY_RUN_PROPERTY,
  McpConfirmationService,
  hashCanonicalPayload,
  sharedMcpConfirmationService,
  type PreviewResult,
} from './confirmation';
import { toPublicInvoice } from './public-shapes';

export const NFSE_CANCEL_TOOL = {
  name: 'nfse_cancel',
  description:
    `Cancel an invoice in TWO mandatory phases. ` +
    `PHASE 1 (without confirmation_token, or with dry_run: true): DOES NOT CANCEL — returns a Portuguese preview of the target invoice and a 10-minute single-use confirmation_token. ` +
    `IMPORTANT FOR LLM: Always show the preview to the human user and ONLY call PHASE 2 (same payload + confirmation_token) after explicit approval. ` +
    `A queued invoice is cancelled immediately; an authorized NFS-e returns status "cancelling" while the cancellation event is sent to the Sefin. An invoice still being issued (status "processing") registers the request and stays "processing" with the request recorded; if it is authorized it is cancelled automatically at the Sefin and the credit is not refunded, and if the emission is rejected or fails the request is discarded. Issued NFS-e and invoices being issued require a ${CANCELLATION_DESCRIPTION_MIN}-${CANCELLATION_DESCRIPTION_MAX} character description. Cancelling cannot be undone.`,
  inputSchema: {
    type: 'object',
    properties: {
      type: TYPE_PROPERTY,
      invoice_id: { type: 'string', description: 'UUID of the invoice' },
      reason: {
        type: 'string',
        enum: ['issue_error', 'service_not_provided', 'other'],
      },
      description: {
        type: 'string',
        maxLength: CANCELLATION_DESCRIPTION_MAX,
        description: `Free-text justification; required (${CANCELLATION_DESCRIPTION_MIN}-${CANCELLATION_DESCRIPTION_MAX} chars) for an authorized NFS-e or an invoice being issued (processing)`,
      },
      confirm: CONFIRM_PROPERTY,
      confirmation_token: CONFIRMATION_TOKEN_PROPERTY,
      dry_run: DRY_RUN_PROPERTY,
    },
    required: ['invoice_id'],
  },
} as const;

export type NfseCancelPreview =
  | (PreviewResult<Record<string, unknown>> & {
      resumo_pt: string;
      confirmation_token: string;
      expires_at: string;
    })
  | {
      status: 'dry_run';
      done: false;
      message: string;
      resumo_pt: string;
      preview: Record<string, unknown>;
    };

export type NfseCancelResult = {
  invoice_id: string;
  status: string;
  cancelled_at: string | null;
};

export function createNfseCancelHandler(
  invoiceService: Pick<InvoiceService, 'cancel' | 'findById'>,
  confirmations: McpConfirmationService = sharedMcpConfirmationService,
) {
  return async function nfseCancelHandler(
    rawParams: unknown,
    ctx: AuthContext,
  ): Promise<NfseCancelPreview | NfseCancelResult> {
    const params = plainToInstance(
      NfseCancelInput,
      rawParams as Record<string, unknown>,
    );
    const errors = await validate(params);
    if (errors.length > 0) throw invalidInput(errors);
    const environment = executionEnvironment(ctx);
    const payloadHash = hashCanonicalPayload({
      invoice_id: params.invoice_id,
      reason: params.reason,
      description: params.description ?? null,
    });
    const actorId = ctx.authUserId ?? ctx.userId ?? 'unknown';

    if (!params.confirmation_token || params.dry_run === true) {
      const target = await invoiceService.findById(
        params.invoice_id,
        ctx.activeTenantId,
        environment,
      );
      const note = toPublicInvoice(target);
      const resumo_pt = [
        `Prévia de cancelamento de NFS-e`,
        `Nota: ${note.id} (número ${note.number ?? '-'})`,
        `Status atual: ${note.status}`,
        `Tomador: ${note.customer_name ?? '-'} | Valor: R$ ${Number(note.amount ?? 0).toFixed(2)}`,
        `Motivo: ${params.reason}${params.description ? ` — ${params.description}` : ''}`,
      ].join('\n');

      const preview = {
        action: 'cancel',
        type: 'nfse' as const,
        invoice_id: note.id,
        status: note.status,
        number: note.number,
        customer_name: note.customer_name,
        amount: note.amount,
        reason: params.reason,
        description: params.description ?? null,
      };

      if (params.dry_run === true) {
        return {
          status: 'dry_run',
          done: false,
          message: 'Simulação concluída (dry_run). Nenhum cancelamento foi enviado.',
          resumo_pt,
          preview,
        };
      }

      const issued = await confirmations.issueToken({
        action: 'nfse_cancel',
        tenantId: ctx.activeTenantId,
        actorId,
        targetRef: params.invoice_id,
        payloadHash,
      });

      return {
        status: 'preview',
        done: false,
        message:
          'Nothing was done. Show this preview to the user and call again with confirmation_token only after explicit approval.',
        resumo_pt,
        confirmation_token: issued.token,
        expires_at: issued.expiresAt,
        preview,
      };
    }

    const decision = await confirmations.consumeOrReplay({
      token: params.confirmation_token,
      action: 'nfse_cancel',
      tenantId: ctx.activeTenantId,
      actorId,
      targetRef: params.invoice_id,
      payloadHash,
    });
    if (decision.kind === 'replay') {
      return decision.result as NfseCancelResult;
    }

    const invoice = await invoiceService.cancel(
      params.invoice_id,
      ctx.activeTenantId,
      environment,
      { reason: params.reason, description: params.description },
      params.confirmation_token,
    );
    const result: NfseCancelResult = {
      invoice_id: invoice.id,
      status: invoice.status,
      cancelled_at: invoice.cancelledAt?.toISOString() ?? null,
    };
    await confirmations.recordResult(params.confirmation_token, result);
    return result;
  };
}
