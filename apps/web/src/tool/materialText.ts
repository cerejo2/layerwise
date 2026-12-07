/** Material names, "choose for me" reasons and printer issues, in the reader's language. */
import {
  isMaterialId,
  type ChoiceReason,
  type MaterialId,
  type PrinterIssue,
} from '@layerwise/materials';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

export function useMaterialText() {
  const { t } = useTranslation();
  return useMemo(() => {
    const name = (id: MaterialId) => t(`materials.names.${id}`);
    const reason = (r: ChoiceReason) => {
      const other = r.params?.other;
      return t(`choice.reason.${r.code}`, {
        ...r.params,
        ...(typeof other === 'string' && isMaterialId(other) ? { other: name(other) } : {}),
      });
    };
    const issue = (i: PrinterIssue, id: MaterialId) =>
      t(`printer.issue.${i}`, { material: name(id) });
    return { name, reason, issue };
  }, [t]);
}
