/** The shop's quote for what the tool will print: the part, or a split's pieces and dowels. */
import { quote, type Quote, type QuoteLine } from '@layerwise/farm';
import { useMemo } from 'react';
import { usePrintTargets } from '../tool/targets';
import { useTool } from '../tool/store';
import { useOrder } from './order';

export interface ShopQuote {
  quote: Quote | null;
  lines: QuoteLine[];
  /** Pieces of a split, dowels apart; 0 when the whole part prints. */
  pieces: number;
}

/** Null until there is a result to price; the quote is null when the shop lacks the filament. */
export function useShopQuote(): ShopQuote | null {
  const { targets, pieces } = usePrintTargets();
  const shop = useTool((s) => s.shop);
  const material = useTool((s) => s.searchMaterial);
  const quantity = useOrder((s) => s.quantity);
  return useMemo(() => {
    if (!shop || !targets) return null;
    const lines = targets.map((tg) => ({
      grams: tg.plan.estimate.grams,
      minutes: tg.plan.estimate.minutes,
      copies: tg.copies,
    }));
    return {
      quote: quote(lines, material, shop.prices, quantity),
      lines,
      pieces: pieces ? pieces.pieces.length : 0,
    };
  }, [shop, targets, material, quantity, pieces]);
}
