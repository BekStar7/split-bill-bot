import Anthropic from '@anthropic-ai/sdk';
import { parsedBillJsonSchema, parsedBillSchema, type ParsedBill } from './schema.js';

const SYSTEM_PROMPT = `You extract structured data from photos of restaurant receipts (Kazakhstan, Russia, CIS — text may be in Russian, Kazakh or English).
Rules:
- Return every purchased line item. Skip headers, addresses, tax IDs, payment method lines.
- Prices are whole currency units (tenge/rubles). Drop kopecks/tiyn by rounding.
- If a line shows quantity (×2, 2 шт, 2 x), report qty and unitPrice; amount is the line total.
- "Сервис", "обслуживание", "надбавка", "service charge" is a SURCHARGE added to the bill → serviceFeeAbs if a sum is printed (preferred), serviceFeePct if only a percent is printed. Never report it as a discount.
- "Скидка", "discount" is subtracted from the bill → discountAbs as a positive number. Only report it when the receipt has an explicit discount line.
- Each receipt line is either a fee or a discount, never both. Sanity check: sum(items) + service − discount must equal total; if it doesn't, re-read the fee/discount lines.
- total is the final amount the customer pays ("Итого", "К оплате", "Total").
- If unsure about a value, still fill your best guess and describe the doubt in notes.
Respond with the parsed receipt as JSON matching the given schema.`;

export interface OcrClient {
  parseReceipt(image: Buffer, mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): Promise<ParsedBill>;
}

export function createClaudeOcr(opts: { apiKey: string; model: string }): OcrClient {
  const client = new Anthropic({ apiKey: opts.apiKey });

  return {
    async parseReceipt(image, mimeType) {
      const res = await client.messages.create({
        model: opts.model,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        // Structured outputs instead of a forced tool call: Sonnet 5.5 / Opus 5.5 reject
        // tool_choice {type: 'tool'} with a 400, while output_config.format works on every current model.
        output_config: {
          format: {
            type: 'json_schema',
            schema: parsedBillJsonSchema as unknown as Record<string, unknown>,
          },
        },
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: { type: 'base64', media_type: mimeType, data: image.toString('base64') },
              },
              { type: 'text', text: 'Extract this receipt.' },
            ],
          },
        ],
      });

      if (res.stop_reason === 'refusal') throw new Error('Model refused to parse the receipt');
      if (res.stop_reason === 'max_tokens') throw new Error('Receipt output was cut off at max_tokens');
      const text = res.content.find((c) => c.type === 'text');
      if (!text || text.type !== 'text') throw new Error('Model did not return structured output');
      return parsedBillSchema.parse(JSON.parse(text.text));
    },
  };
}
