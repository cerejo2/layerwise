/**
 * A window on the printer's screen: a title bar you drag it by, a close box, and it comes to the
 * front when you touch it. On a phone the windows stack and don't move.
 */
import { motion, useDragControls } from 'motion/react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  title: string;
  style: CSSProperties;
  front: boolean;
  floating: boolean;
  bounds: RefObject<HTMLElement | null>;
  onFront: () => void;
  onClose?: () => void;
  className?: string;
  children: ReactNode;
}

export function Window({
  title,
  style,
  front,
  floating,
  bounds,
  onFront,
  onClose,
  className,
  children,
}: Props) {
  const { t } = useTranslation();
  const drag = useDragControls();
  return (
    <motion.section
      aria-label={title}
      className={`fw-window ${floating ? '' : '!relative !inset-auto mb-4 w-full'} ${className ?? ''}`}
      style={floating ? style : undefined}
      data-front={front}
      drag={floating}
      dragControls={drag}
      dragListener={false}
      dragMomentum={false}
      dragConstraints={bounds}
      dragElastic={0.05}
      onPointerDownCapture={onFront}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
    >
      <header
        className="fw-titlebar"
        onPointerDown={(e) => {
          if (floating) drag.start(e);
        }}
      >
        <span>{title}</span>
        <span className="fw-titlebar-stripes" aria-hidden="true" />
        {onClose && (
          <button
            type="button"
            className="px-1"
            aria-label={t('firmware.windows.close')}
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
    </motion.section>
  );
}
