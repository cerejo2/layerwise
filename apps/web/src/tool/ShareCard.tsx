/**
 * The share card (WORKFLOW §5.2, stretch): the before → after as a 5-second clip with the support
 * it saves, to post. The 3D view replays the turn while it records (shareClip.ts). Shown only
 * when the pose saves support against the one the part was opened in.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { panel } from '../components/ui';
import { durationMs, useCssVars } from '../lib/cssVars';
import { TURN_OF_HERO } from '../lib/motion';
import { partFileBase, saveFile } from './files';
import { recordClip } from './shareClip';
import { replayTurn, useTool } from './store';

type Status =
  | { kind: 'idle' }
  | { kind: 'recording'; left: number }
  | { kind: 'saved'; name: string }
  | { kind: 'error' };

const HERO = ['--lw-dur-hero'] as const;
/** The bed scene's beat before the turn (BedScene), and the whole clip. */
const BEAT_MS = 350;
const CLIP_MS = 5000;

export function ShareCard() {
  const { t, i18n } = useTranslation();
  const s = useTool();
  const turn = durationMs(useCssVars(HERO)['--lw-dur-hero']) * TURN_OF_HERO;
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const search = s.search;
  if (!search || s.step !== 'result' || s.splitView) return null;
  const now = search.evaluations[s.selected].metrics.supportVolume;
  const before = search.evaluations[search.baselineIndex].metrics.supportVolume;
  const saved = before > 0 && now < before ? 1 - now / before : 0;
  if (saved < 0.01) return null;
  const still = turn <= 0;

  const run = async () => {
    const pct = new Intl.NumberFormat(i18n.resolvedLanguage, {
      style: 'percent',
      maximumFractionDigits: 0,
    });
    const label =
      s.source?.kind === 'fixture' ? t(`fixtures.${s.source.id}`) : (s.source?.name ?? '');
    let left = Math.ceil(CLIP_MS / 1000);
    setStatus(still ? { kind: 'idle' } : { kind: 'recording', left });
    try {
      const clip = await recordClip(
        saved,
        {
          percent: (v) => pct.format(v),
          line: t('results.supportSaved'),
          site: `${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, ''),
        },
        { beat: BEAT_MS, turn, total: CLIP_MS },
        replayTurn,
        (ms) => {
          const sec = Math.ceil(ms / 1000);
          if (sec !== left) setStatus({ kind: 'recording', left: (left = sec) });
        },
      );
      const name = `${partFileBase(label)}-layerwise.${clip.ext}`;
      saveFile(name, clip.blob);
      setStatus({ kind: 'saved', name });
    } catch {
      setStatus({ kind: 'error' });
    }
  };

  return (
    <section aria-labelledby="share-title" className={`${panel} p-5`}>
      <h2 id="share-title" className="text-sm font-medium">
        {t('share.title')}
      </h2>
      <p className="mt-1 text-xs text-fg-muted text-pretty">
        {t(still ? 'share.introStill' : 'share.intro')}
      </p>
      <button
        type="button"
        disabled={status.kind === 'recording'}
        onClick={() => void run()}
        className="mt-4 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-md border border-border-strong px-4 text-sm font-medium text-fg transition-colors duration-150 ease-out hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status.kind === 'recording'
          ? t('share.recording', { count: status.left })
          : t(still ? 'share.saveStill' : 'share.record')}
      </button>
      <p className="mt-1.5 text-xs text-fg-muted text-pretty">
        {t(still ? 'share.noteStill' : 'share.note')}
      </p>
      <p aria-live="polite" className="mt-1.5 text-xs text-pretty empty:hidden">
        {status.kind === 'saved' && (
          <span className="lw-rise inline-block text-success">
            {t('export.saved', { name: status.name })}
          </span>
        )}
        {status.kind === 'error' && <span className="text-danger">{t('share.error')}</span>}
      </p>
    </section>
  );
}
