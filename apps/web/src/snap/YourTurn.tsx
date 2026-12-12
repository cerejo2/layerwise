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

  return (
    <div data-ui className="sn-panel p-5 sm:p-7">
      <p className="sn-mono sn-muted text-xs uppercase">{t('snap.play.kicker')}</p>
      <h2 className="sn-display mt-2 text-[clamp(2.1rem,3.4vw,3.3rem)]">{t('snap.play.title')}</h2>
      <p className="mt-3 leading-relaxed">{t('snap.play.body', { count: FILM.poses.length })}</p>

      <div role="group" aria-label={t('snap.play.choose')} className="mt-5 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={choice === p.index}
            className="sn-chip sn-chip--lg"
            onClick={() => onChoose(p.index)}
          >
            {presetLabel(p.key)}
          </button>
        ))}
      </div>

      <label className="mt-5 block">
        <span className="sn-mono sn-muted text-xs uppercase">{t('snap.play.slider')}</span>
        <input
          type="range"
          className="sn-range mt-2 w-full"
          min={0}
          max={ORDER.length - 1}
          step={1}
          value={rank}
          aria-valuetext={`${name}, ${rankText}`}
          onChange={(e) => onChoose(ORDER[Number(e.target.value)])}
        />
      </label>

      <div aria-live="polite" className="mt-4">
        <p className="sn-mono sn-muted text-xs uppercase">
          {name} · {rankText}
        </p>
        <p
          className={`sn-display mt-1 text-[clamp(1.9rem,2.6vw,2.5rem)] ${v.holds ? 'sn-good' : 'sn-bad'}`}
        >
          {v.holds ? t('snap.play.holds', { x: f.one(v.margin) }) : t('snap.play.breaks')}
        </p>
        <dl className="sn-mono mt-3 grid grid-cols-[auto_1fr] gap-x-4 text-sm">
          {(
            [
              [
                t('snap.play.pull'),
                pull === 'angle'
                  ? t('snap.play.pullAngle', { pct: f.int(pose.across * 100) })
                  : t(`landing.readout.${pull}`),
              ],
              [t('snap.play.strength'), t('snap.play.mpa', { v: f.int(pose.strength) })],
              [t('snap.play.load'), t('snap.play.mpa', { v: f.int(FILM.stress) })],
              [t('landing.readout.support'), `${f.one(pose.support / 1000)} cm³`],
              [t('landing.readout.height'), `${f.int(pose.height)} mm`],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="sn-line contents">
              <dt className="sn-muted border-t border-[var(--sn-line)] py-1.5">{label}</dt>
              <dd className="border-t border-[var(--sn-line)] py-1.5">{value}</dd>
            </div>
          ))}
        </dl>
        {preset && (
          <p className="sn-muted mt-3 text-sm leading-relaxed">
            {t(`snap.play.note.${preset}`, {
              times: f.int(Math.round(pose.height / PICK.height)),
            })}
          </p>
        )}
      </div>
      <p className="sn-mono sn-muted mt-4 text-xs">{t('snap.play.hint')}</p>
      <p className="sn-mono sn-muted mt-1 text-xs">{t('snap.play.estimate')}</p>
    </div>
  );
}
