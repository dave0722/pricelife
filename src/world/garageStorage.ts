/**
 * Multi-Slot Persistent Garage Storage (localStorage)
 * Lets players store and retrieve up to 6 favorite vehicles (including saved paint/finish/rims/underglow)
 * from the Auto Mechanic Shop & player estate garages.
 */
import type { VehicleCustom } from './customization';

export interface GarageSlotEntry {
  slot: number;
  vehicleId: string;
  nickname?: string;
  custom?: VehicleCustom;
  savedAt: number;
}

const STORAGE_KEY = 'pricelife.world.garageSlots.v1';
export const GARAGE_SLOT_COUNT = 6;

export function loadGarageSlots(): (GarageSlotEntry | null)[] {
  const out: (GarageSlotEntry | null)[] = Array.from({ length: GARAGE_SLOT_COUNT }, () => null);
  try {
    const raw = (globalThis as any).localStorage?.getItem(STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.slot === 'number' && item.slot >= 0 && item.slot < GARAGE_SLOT_COUNT && typeof item.vehicleId === 'string') {
          out[item.slot] = item;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return out;
}

export function saveGarageSlot(slot: number, vehicleId: string, custom?: VehicleCustom, nickname?: string): (GarageSlotEntry | null)[] {
  const slots = loadGarageSlots();
  if (slot >= 0 && slot < GARAGE_SLOT_COUNT) {
    slots[slot] = { slot, vehicleId, nickname, custom, savedAt: Date.now() };
    try {
      (globalThis as any).localStorage?.setItem(STORAGE_KEY, JSON.stringify(slots));
    } catch {
      // ignore storage errors
    }
  }
  return slots;
}

export function clearGarageSlot(slot: number): (GarageSlotEntry | null)[] {
  const slots = loadGarageSlots();
  if (slot >= 0 && slot < GARAGE_SLOT_COUNT) {
    slots[slot] = null;
    try {
      (globalThis as any).localStorage?.setItem(STORAGE_KEY, JSON.stringify(slots));
    } catch {
      // ignore storage errors
    }
  }
  return slots;
}
