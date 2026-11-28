/** The player's painted look: chosen character x outfit unlocked by lifetime Daily Run points (shared across characters). */
import { useStore } from '../../store/game';
import { characterFor, outfitName, outfitNames } from '../../game/characters';
import { CHAR_OUTFITS } from './assets';
import { outfitFor } from './player';

export function outfitImages(charId: string | null | undefined) { return CHAR_OUTFITS[characterFor(charId).id]; }
export function usePlayerLook() {
  const charId = useStore((s) => s.game.profile.characterId);
  const outfit = useStore((s) => outfitFor(s.game));
  const ch = characterFor(charId);
  return { ch, outfit, imgs: CHAR_OUTFITS[ch.id], img: CHAR_OUTFITS[ch.id][outfit], name: outfitName(ch.id, outfit), names: outfitNames(ch.id) };
}
