/**
 * What a shop's client adds to their part before sending it: how many, a note, a way to reach
 * them. Kept apart from the tool's store, which knows nothing of orders.
 */
import { MAX_QUANTITY } from '@layerwise/farm';
import { create } from 'zustand';

export interface Order {
  quantity: number;
  note: string;
  contact: string;
}

export const useOrder = create<Order>()(() => ({ quantity: 1, note: '', contact: '' }));

export const setQuantity = (n: number) =>
  useOrder.setState({ quantity: Math.min(MAX_QUANTITY, Math.max(1, Math.round(n) || 1)) });
export const setOrder = (patch: Partial<Omit<Order, 'quantity'>>) => useOrder.setState(patch);
