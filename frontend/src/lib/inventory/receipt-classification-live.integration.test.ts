import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractReceipt, ReceiptScanError } from './receipt-scan';

describe.runIf(process.env.CC_RECEIPT_CLASSIFICATION_LIVE_TEST === '1')(
  'opt-in synthetic placeholder classification',
  () => {
    it('rejects a legible Lorem ipsum template as invalid_document', async () => {
      const file = process.env.CC_RECEIPT_INVALID_IMAGE;
      if (!file) throw new Error('Synthetic template fixture required');
      await expect(extractReceipt(readFileSync(file), 'image/png')).rejects.toEqual(
        new ReceiptScanError('invalid_document')
      );
    }, 110000);
  }
);
