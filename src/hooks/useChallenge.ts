import { useToast } from '../components/Toast';
import { finishChallenge, markChallenge } from '../utils/actions';
import type { ChallengeState } from '../utils/challenges';
import { todayKey } from '../utils/dates';
import { buzz, playChime } from '../utils/sound';
import { useOnce } from './useOnce';

/** What a tap on a challenge does, the same on Today and on its own page. */
export function useChallenge(sound: boolean) {
  const toast = useToast(), once = useOnce();
  return {
    tick: async (state: ChallengeState) => {
      const today = todayKey();
      await markChallenge(state.row.id, today, !state.today);
      if (!state.today) buzz(14);
    },
    collect: (state: ChallengeState) => once(async () => {
      const result = await finishChallenge(state.row);
      if (sound) playChime('award');
      buzz([14, 50, 14]);
      toast(result.message, 'success');
    }),
  };
}
