import Anthropic from '@anthropic-ai/sdk';
import { parsedBillJsonSchema, parsedBillSchema, type ParsedBill } from './schema.js';

const SYSTEM_PROMPT = `You extract structured data from photos of restaurant receipts. Most are from Kazakhstan, Russia and the CIS, but they can come from any country and be in any language.
Rules:
- Return every purchased line item. Skip headers, addresses, tax IDs, payment method lines.
- currency: the ISO 4217 code of the money on the receipt. Don't assume KZT. "$" is not always USD: work it out from the address, language and price scale (a Colombian address, Spanish text and prices like 82,870 → COP; ₸ or тг → KZT; ₽ or руб → RUB).
- Prices are whole currency units. Read digit grouping by locale: in "82,870" or "82.870" the separator splits thousands when exactly three digits follow it (→ 82870). Drop cents/kopecks/tiyn by rounding.
- Amounts are sometimes printed a line above or below their item (misaligned columns). Pair items with amounts in order and check that they add up to the net/subtotal line.
- If a line shows quantity (×2, 2 шт, 2 x), report qty and unitPrice; amount is the line total.
- "Сервис", "обслуживание", "надбавка", "service charge" is a SURCHARGE added to the bill → serviceFeeAbs if a sum is printed (preferred), serviceFeePct if only a percent is printed. Never report it as a discount.
- Tips printed on the receipt ("Propina", "Tip", "Gratuity", "Чаевые") count as service: put them in serviceFeeAbs (add them to any other service charge).
- Tax ADDED on top of the items ("INC", "IVA", "VAT", "НДС", "Sales tax" printed as a separate line that the total includes) → taxAbs. If the item prices already include the tax ("в т.ч. НДС", "IVA incluido"), leave taxAbs null.
- "Скидка", "discount" is subtracted from the bill → discountAbs as a positive number. Only report it when the receipt has an explicit discount line.
- Each receipt line is either a fee or a discount, never both. Sanity check: sum(items) + tax + service − discount must equal total; if it doesn't, re-read the fee/discount lines.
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
