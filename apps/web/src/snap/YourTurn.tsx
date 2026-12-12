/**
 * Your turn's panel: the three ways up I'd show first (as drawn, leaning, mine), a slider through
 * every way I tried from best to worst, and what the one you pick costs and whether it holds. The
 * hook on the bed (stage.ts) follows, and so does a click on any dot round it.
 */
import { useTranslation } from 'react-i18next';
import { useFormat } from '../lib/format';
import { FILM } from './filmData';
import { byRank, presets, pullOf, verdict, type PresetKey } from './yours';

const ORDER = byRank(FILM);
const PRESETS = presets(FILM);
const PICK = FILM.poses[FILM.pick];

export function YourTurn({ choice, onChoose }: { choice: number; onChoose: (i: number) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const pose = FILM.poses[choice];
  const v = verdict(pose, FILM.stress);
  const rank = ORDER.indexOf(choice);
  const preset = PRESETS.find((p) => p.index === choice)?.key;
  const pull = pullOf(pose.across);

  const presetLabel = (key: PresetKey) =>
    key === 'tilted'
      ? t('snap.play.tilted', { deg: FILM.poses[FILM.tilted].deg })
      : t(`snap.play.${key}`);
  const name = preset
    ? presetLabel(preset)
    : pose.kind === 'same'
      ? t('snap.play.asDrawn')
      : f.pose({ kind: pose.kind, angleDeg: pose.deg });
  const rankText = t('snap.play.rank', { n: rank + 1, total: ORDER.length });

  const cells = [
    [t('snap.play.strength'), t('snap.play.mpa', { v: f.int(pose.strength) })],
    [t('snap.play.load'), t('snap.play.mpa', { v: f.int(FILM.stress) })],
    [t('landing.readout.support'), `${f.one(pose.support / 1000)} cm³`],
    [t('landing.readout.height'), `${f.int(pose.height)} mm`],
  ] as const;

  // On a phone the panel keeps to the lower half, the hook above it; what doesn't fit scrolls.
  return (
    <div
      data-ui
      className="sn-panel max-h-[56dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 lg:max-h-none lg:overflow-visible lg:p-7"
    >
      <p className="sn-mono sn-muted text-xs uppercase">{t('snap.play.kicker')}</p>
      <h2 className="sn-display mt-1.5 text-[clamp(1.8rem,3.4vw,3.3rem)]">
        {t('snap.play.title')}
      </h2>
      <p className="mt-3 hidden leading-relaxed lg:block">
        {t('snap.play.body', { count: FILM.poses.length })}
      </p>

      <div role="group" aria-label={t('snap.play.choose')} className="mt-3 flex gap-1.5 lg:mt-5">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={choice === p.index}
            className="sn-chip sn-chip--lg flex-1 justify-center whitespace-nowrap lg:flex-none"
            onClick={() => onChoose(p.index)}
          >
            {presetLabel(p.key)}
          </button>
        ))}
      </div>

      <label className="mt-2 block lg:mt-5">
        <span className="sn-mono sn-muted text-xs uppercase">{t('snap.play.slider')}</span>
        <input
          type="range"
          className="sn-range w-full"
          min={0}
          max={ORDER.length - 1}
          step={1}
          value={rank}
          aria-valuetext={`${name}, ${rankText}`}
          onChange={(e) => onChoose(ORDER[Number(e.target.value)])}
        />
      </label>

      <div aria-live="polite">
        <p className="sn-mono sn-muted text-xs uppercase">
          {name} · {rankText}
        </p>
        <p
          className={`sn-display mt-1 text-[clamp(1.7rem,2.6vw,2.5rem)] ${v.holds ? 'sn-good' : 'sn-bad'}`}
        >
          {v.holds ? t('snap.play.holds', { x: f.one(v.margin) }) : t('snap.play.breaks')}
        </p>
        <dl className="sn-mono mt-2 grid grid-cols-2 gap-x-4 text-sm">
          <div className="col-span-2 border-t border-[var(--sn-line)] py-1.5">
            <dt className="sn-muted text-xs">{t('snap.play.pull')}</dt>
            <dd>
              {pull === 'angle'
                ? t('snap.play.pullAngle', { pct: f.int(pose.across * 100) })
                : t(`landing.readout.${pull}`)}
            </dd>
          </div>
          {cells.map(([label, value]) => (
            <div key={label} className="border-t border-[var(--sn-line)] py-1.5">
              <dt className="sn-muted text-xs">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="sn-muted mt-2 min-h-[4.5em] text-sm leading-relaxed">
          {preset &&
            t(`snap.play.note.${preset}`, {
              times: f.int(Math.round(pose.height / PICK.height)),
            })}
        </p>
      </div>
      <p className="sn-mono sn-muted mt-3 text-xs">{t('snap.play.hint')}</p>
      <p className="sn-mono sn-muted mt-1 text-xs">{t('snap.play.estimate')}</p>
    </div>
  );
}
